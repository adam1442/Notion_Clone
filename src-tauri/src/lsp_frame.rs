//! Content-Length framing for JSON-RPC over stdio (the Language Server Protocol base protocol).
//!
//! Pure logic: no I/O, no Tauri. `FrameParser` is an incremental decoder that accepts bytes at
//! ARBITRARY read boundaries (a header split in two reads, a body split in a hundred, many frames in
//! one read) and yields complete bodies. `encode` builds an outgoing frame.
//!
//! ```text
//! Content-Length: 52\r\n
//! [Content-Type: application/vscode-jsonrpc; charset=utf-8\r\n]
//! \r\n
//! {"jsonrpc":"2.0", ...}            <- exactly 52 BYTES (not characters)
//! ```
//!
//! Robustness
//! * Memory is bounded: the buffer never holds more than one header block (`MAX_HEADER_BYTES`) plus
//!   one body (`max_body`) plus the last read. A body larger than `max_body` is DISCARDED while it
//!   streams in (it is never buffered) and reported as `FrameError::BodyTooLarge`.
//! * Garbage / invalid headers are reported and the parser re-synchronises on the next header block
//!   instead of dying, so one bad frame never kills a language-server session.
//! * Header names are case-insensitive; unknown headers (Content-Type) are ignored.

pub const MAX_HEADER_BYTES: usize = 8 * 1024;
pub const DEFAULT_MAX_BODY: usize = 64 * 1024 * 1024;

const SEPARATOR: &[u8] = b"\r\n\r\n";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FrameError {
    /// No `\r\n\r\n` within `MAX_HEADER_BYTES`: the stream is not framed LSP data.
    HeaderTooLarge,
    /// A complete header block without a `Content-Length` field.
    MissingContentLength(String),
    InvalidContentLength(String),
    /// The announced body exceeds the limit; the body is skipped without being buffered.
    BodyTooLarge { announced: usize, limit: usize },
}

impl std::fmt::Display for FrameError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            FrameError::HeaderTooLarge => write!(f, "invalid LSP frame: header block larger than {MAX_HEADER_BYTES} bytes"),
            FrameError::MissingContentLength(h) => write!(f, "invalid LSP frame: header block without Content-Length ({h:?})"),
            FrameError::InvalidContentLength(v) => write!(f, "invalid LSP frame: bad Content-Length value {v:?}"),
            FrameError::BodyTooLarge { announced, limit } => {
                write!(f, "LSP message of {announced} bytes exceeds the {limit} byte limit and was dropped")
            }
        }
    }
}

pub struct FrameParser {
    buf: Vec<u8>,
    pos: usize,
    /// Body length of the frame whose header was already consumed.
    body_len: Option<usize>,
    /// Bytes of an oversized body that still have to be thrown away.
    skip: usize,
    max_body: usize,
}

impl FrameParser {
    pub fn new(max_body: usize) -> Self {
        FrameParser { buf: Vec::new(), pos: 0, body_len: None, skip: 0, max_body }
    }

    /// Appends bytes read from the stream.
    pub fn push(&mut self, data: &[u8]) {
        let mut data = data;
        if self.skip > 0 {
            let n = self.skip.min(data.len());
            self.skip -= n;
            data = &data[n..];
        }
        if data.is_empty() {
            return;
        }
        // Compact consumed bytes before growing.
        if self.pos > 0 && (self.pos >= 64 * 1024 || self.pos * 2 >= self.buf.len()) {
            self.buf.drain(..self.pos);
            self.pos = 0;
        }
        self.buf.extend_from_slice(data);
    }

    /// Bytes currently buffered (tests / diagnostics).
    pub fn buffered(&self) -> usize {
        self.buf.len() - self.pos
    }

    /// Returns the next complete body, an error, or `None` when more input is needed.
    /// Call repeatedly until it returns `None` after every `push`.
    pub fn next_frame(&mut self) -> Option<Result<Vec<u8>, FrameError>> {
        loop {
            let avail = &self.buf[self.pos..];
            if let Some(len) = self.body_len {
                if avail.len() < len {
                    return None;
                }
                let body = avail[..len].to_vec();
                self.pos += len;
                self.body_len = None;
                return Some(Ok(body));
            }
            let Some(sep) = find(avail, SEPARATOR) else {
                if avail.len() > MAX_HEADER_BYTES {
                    // Not LSP data. Keep the last 3 bytes (a separator may straddle the cut).
                    let keep = avail.len() - 3;
                    self.pos += keep;
                    return Some(Err(FrameError::HeaderTooLarge));
                }
                return None;
            };
            if sep > MAX_HEADER_BYTES {
                self.pos += sep + SEPARATOR.len();
                return Some(Err(FrameError::HeaderTooLarge));
            }
            let header = String::from_utf8_lossy(&avail[..sep]).into_owned();
            self.pos += sep + SEPARATOR.len();
            match parse_header(&header) {
                Ok(len) if len > self.max_body => {
                    let have = self.buf.len() - self.pos;
                    let drop_now = have.min(len);
                    self.pos += drop_now;
                    self.skip = len - drop_now;
                    return Some(Err(FrameError::BodyTooLarge { announced: len, limit: self.max_body }));
                }
                Ok(len) => self.body_len = Some(len), // loop: the body may already be buffered
                Err(e) => return Some(Err(e)),
            }
        }
    }
}

fn find(hay: &[u8], needle: &[u8]) -> Option<usize> {
    hay.windows(needle.len()).position(|w| w == needle)
}

fn parse_header(block: &str) -> Result<usize, FrameError> {
    let mut length: Option<Result<usize, FrameError>> = None;
    const NAME: &str = "content-length:";
    for line in block.split("\r\n") {
        // `find` (not equality) so that stray bytes in front of the field (after a resync) are tolerated.
        let Some(i) = line.to_ascii_lowercase().find(NAME) else { continue };
        let v = line[i + NAME.len()..].trim();
        length = Some(if !v.is_empty() && v.bytes().all(|b| b.is_ascii_digit()) {
            v.parse::<usize>().map_err(|_| FrameError::InvalidContentLength(v.to_string()))
        } else {
            Err(FrameError::InvalidContentLength(v.to_string()))
        });
    }
    match length {
        Some(r) => r,
        None => Err(FrameError::MissingContentLength(block.chars().take(80).collect())),
    }
}

/// Builds `Content-Length: N\r\n\r\n<body>` (N counts bytes).
pub fn encode(body: &[u8]) -> Vec<u8> {
    let head = format!("Content-Length: {}\r\n\r\n", body.len());
    let mut out = Vec::with_capacity(head.len() + body.len());
    out.extend_from_slice(head.as_bytes());
    out.extend_from_slice(body);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn drain(p: &mut FrameParser) -> Vec<Result<Vec<u8>, FrameError>> {
        let mut v = Vec::new();
        while let Some(x) = p.next_frame() {
            v.push(x);
        }
        v
    }

    fn bodies(stream: &[u8], chunk: usize) -> Vec<Result<Vec<u8>, FrameError>> {
        let mut p = FrameParser::new(1024);
        let mut out = Vec::new();
        for c in stream.chunks(chunk.max(1)) {
            p.push(c);
            out.extend(drain(&mut p));
        }
        out
    }

    #[test]
    fn single_frame_every_chunk_size() {
        let msg = br#"{"jsonrpc":"2.0","method":"x"}"#;
        let frame = encode(msg);
        for chunk in 1..=frame.len() {
            let r = bodies(&frame, chunk);
            assert_eq!(r, vec![Ok(msg.to_vec())], "chunk size {chunk}");
        }
    }

    #[test]
    fn many_frames_in_one_read_and_split_reads() {
        let a = br#"{"id":1}"#.to_vec();
        let b = "{\"s\":\"h\u{e9}llo \u{fa}\u{4e16}\"}".as_bytes().to_vec(); // multi-byte: length is BYTES
        let c = br#"{}"#.to_vec();
        let mut stream = Vec::new();
        for m in [&a, &b, &c] {
            stream.extend(encode(m));
        }
        for chunk in [1, 2, 3, 5, 7, 11, 64, stream.len()] {
            let r = bodies(&stream, chunk);
            assert_eq!(r, vec![Ok(a.clone()), Ok(b.clone()), Ok(c.clone())], "chunk size {chunk}");
        }
    }

    #[test]
    fn header_case_and_extra_headers() {
        let stream = b"content-length: 2\r\nContent-Type: application/vscode-jsonrpc; charset=utf-8\r\n\r\n{}";
        assert_eq!(bodies(stream, 4), vec![Ok(b"{}".to_vec())]);
    }

    #[test]
    fn zero_length_body() {
        assert_eq!(bodies(b"Content-Length: 0\r\n\r\n", 3), vec![Ok(Vec::new())]);
    }

    #[test]
    fn partial_input_yields_nothing_until_complete() {
        let mut p = FrameParser::new(1024);
        p.push(b"Content-Le");
        assert!(p.next_frame().is_none());
        p.push(b"ngth: 5\r\n\r");
        assert!(p.next_frame().is_none());
        p.push(b"\n12");
        assert!(p.next_frame().is_none());
        p.push(b"345");
        assert_eq!(p.next_frame(), Some(Ok(b"12345".to_vec())));
        assert!(p.next_frame().is_none());
        assert_eq!(p.buffered(), 0);
    }

    #[test]
    fn missing_and_invalid_length_resync() {
        let mut stream = b"Foo: bar\r\n\r\n".to_vec();
        stream.extend(b"Content-Length: abc\r\n\r\n");
        stream.extend(b"Content-Length: -1\r\n\r\n");
        stream.extend(encode(b"{\"ok\":true}"));
        let r = bodies(&stream, 5);
        assert!(matches!(r[0], Err(FrameError::MissingContentLength(_))));
        assert!(matches!(r[1], Err(FrameError::InvalidContentLength(_))));
        assert!(matches!(r[2], Err(FrameError::InvalidContentLength(_))));
        assert_eq!(r[3], Ok(b"{\"ok\":true}".to_vec()));
        assert_eq!(r.len(), 4);
    }

    #[test]
    fn oversized_body_is_skipped_without_buffering() {
        let mut p = FrameParser::new(16);
        let big = vec![b'x'; 100];
        let mut stream = encode(&big);
        stream.extend(encode(b"{\"after\":1}"));
        let mut out = Vec::new();
        let mut max_buffered = 0;
        for c in stream.chunks(7) {
            p.push(c);
            out.extend(drain(&mut p));
            max_buffered = max_buffered.max(p.buffered());
        }
        assert_eq!(out[0], Err(FrameError::BodyTooLarge { announced: 100, limit: 16 }));
        assert_eq!(out[1], Ok(b"{\"after\":1}".to_vec()));
        assert_eq!(out.len(), 2);
        assert!(max_buffered < 64, "oversized body must not be buffered ({max_buffered})");
    }

    #[test]
    fn header_flood_is_bounded() {
        let mut p = FrameParser::new(1024);
        let mut errors = 0;
        for _ in 0..50 {
            p.push(&vec![b'a'; 1000]);
            for r in drain(&mut p) {
                assert_eq!(r, Err(FrameError::HeaderTooLarge));
                errors += 1;
            }
            assert!(p.buffered() <= MAX_HEADER_BYTES + 1000);
        }
        assert!(errors > 0);
        // and it still recovers
        p.push(&encode(b"{}"));
        let r = drain(&mut p);
        assert_eq!(r.last(), Some(&Ok(b"{}".to_vec())));
    }

    #[test]
    fn encode_counts_bytes() {
        let f = encode("\u{e9}".as_bytes());
        assert!(f.starts_with(b"Content-Length: 2\r\n\r\n"));
    }
}
