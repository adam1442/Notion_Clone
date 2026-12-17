//! Native project search engine (pure logic: no Tauri, so it is unit-testable on any host).
//!
//! * One blocking walk (`ignore::WalkBuilder`, sorted per directory => stable result order), one file
//!   in memory at a time (capped by `max_file_size`), results handed to a sink in batches.
//! * `Mode::Files` lists files; `Mode::Text` searches line by line with the `regex` crate.
//! * Columns / lengths are UTF-16 code units, 1-based, exactly like the browser implementation.
//! * Binary files (NUL in the first 8 KB), oversized files and unreadable files are skipped (the
//!   latter are counted in `Summary::errors`).
//! * Cancellation is an `AtomicBool` polled per directory entry and every 256 lines.
//! * Whole-word matching is verified after the match (the `regex` crate has no look-around):
//!   the characters before/after must not be letters, digits or `_`.

use std::fs::File;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use globset::{GlobBuilder, GlobMatcher};
use ignore::WalkBuilder;
use regex::{Regex, RegexBuilder};

pub const DEFAULT_MAX_FILE_SIZE: u64 = 2 * 1024 * 1024;
/// Hard ceiling regardless of what the caller asks for (bounded memory on weak machines).
pub const HARD_MAX_FILE_SIZE: u64 = 32 * 1024 * 1024;
const BINARY_PROBE: usize = 8192;
const PREVIEW_UNITS: usize = 2000;
const MATCH_BATCH: usize = 200;
const FILE_BATCH: usize = 2000;
const FLUSH_EVERY: Duration = Duration::from_millis(40);

/// Directories that are never searched (unless `respect_gitignore` is off, then only `.git`).
const SKIP_DIRS: [&str; 6] = ["bin", "obj", "node_modules", ".vs", ".idea", ".git"];

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Mode {
    Text,
    Files,
}

#[derive(Debug, Clone)]
pub struct MatchOut {
    pub path: String,
    pub line: u32,
    pub column: u32,
    pub length: u32,
    pub preview: String,
}

pub enum Event {
    Matches(Vec<MatchOut>),
    Files(Vec<String>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Status {
    Done,
    Capped,
    Cancelled,
}

#[derive(Debug, Clone)]
pub struct Summary {
    pub status: Status,
    pub files_scanned: usize,
    pub matches: usize,
    /// Entries that could not be read (permissions, sharing violations, vanished files).
    pub errors: usize,
}

// ---------------------------------------------------------------------------------------------
// Globs (same semantics as `platform/glob.ts`: slash-less globs match any path segment)
// ---------------------------------------------------------------------------------------------

#[derive(Default)]
pub struct GlobList {
    seg: Vec<GlobMatcher>,
    full: Vec<GlobMatcher>,
}

impl GlobList {
    pub fn compile(patterns: &[String]) -> Result<GlobList, String> {
        let mut l = GlobList::default();
        for raw in patterns {
            let mut p = raw.trim().replace('\\', "/");
            let has_slash = p.contains('/');
            while let Some(rest) = p.strip_prefix("./") {
                p = rest.to_string();
            }
            let p = p.trim_start_matches('/');
            if p.is_empty() {
                continue;
            }
            let m = GlobBuilder::new(p)
                .literal_separator(true)
                .case_insensitive(cfg!(windows))
                .build()
                .map_err(|e| format!("EINVAL: invalid glob {raw:?}: {e}"))?
                .compile_matcher();
            if has_slash {
                l.full.push(m);
            } else {
                l.seg.push(m);
            }
        }
        Ok(l)
    }

    pub fn is_empty(&self) -> bool {
        self.seg.is_empty() && self.full.is_empty()
    }

    /// `rel` uses `/`.
    pub fn matches_file(&self, rel: &str) -> bool {
        self.full.iter().any(|g| g.is_match(rel)) || (!self.seg.is_empty() && rel.split('/').any(|s| self.seg.iter().any(|g| g.is_match(s))))
    }

    /// True when everything below directory `rel` would match (used to prune the walk).
    pub fn prunes_dir(&self, rel: &str) -> bool {
        if !self.seg.is_empty() && rel.split('/').any(|s| self.seg.iter().any(|g| g.is_match(s))) {
            return true;
        }
        if self.full.is_empty() {
            return false;
        }
        let probe = format!("{rel}/\u{1}");
        self.full.iter().any(|g| g.is_match(&probe))
    }
}

// ---------------------------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------------------------

pub struct LineMatcher {
    re: Regex,
    whole_word: bool,
}

impl LineMatcher {
    pub fn new(pattern: &str, is_regex: bool, case_sensitive: bool, whole_word: bool) -> Result<LineMatcher, String> {
        if pattern.is_empty() {
            return Err("EINVAL: empty search pattern".to_string());
        }
        let src = if is_regex { pattern.to_string() } else { regex::escape(pattern) };
        let re = RegexBuilder::new(&src)
            .case_insensitive(!case_sensitive)
            .unicode(true)
            .size_limit(8 << 20)
            .dfa_size_limit(8 << 20)
            .build()
            .map_err(|e| format!("EINVAL: invalid regular expression: {e}"))?;
        Ok(LineMatcher { re, whole_word })
    }

    /// Byte ranges of the matches in `line`.
    fn find_all(&self, line: &str, out: &mut Vec<(usize, usize)>) {
        out.clear();
        let mut pos = 0usize;
        while pos <= line.len() {
            let Some(m) = self.re.find_at(line, pos) else { break };
            if m.start() == m.end() {
                pos = next_boundary(line, m.end());
                continue;
            }
            if !self.whole_word || word_bounded(line, m.start(), m.end()) {
                out.push((m.start(), m.end()));
                pos = m.end();
            } else {
                pos = next_boundary(line, m.start());
            }
        }
    }
}

fn next_boundary(s: &str, idx: usize) -> usize {
    s[idx.min(s.len())..].chars().next().map_or(s.len() + 1, |c| idx + c.len_utf8())
}

fn is_word(c: char) -> bool {
    c.is_alphanumeric() || c == '_'
}

fn word_bounded(line: &str, start: usize, end: usize) -> bool {
    let before = line[..start].chars().next_back().map_or(true, |c| !is_word(c));
    let after = line[end..].chars().next().map_or(true, |c| !is_word(c));
    before && after
}

pub struct Plan {
    pub root: PathBuf,
    pub mode: Mode,
    pub matcher: Option<LineMatcher>,
    pub include: GlobList,
    pub exclude: GlobList,
    pub respect_gitignore: bool,
    pub max_results: usize,
    pub max_file_size: u64,
    /// Native path -> frontend path (`paths::to_frontend` in the app).
    pub to_front: fn(&Path) -> String,
}

// ---------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------

struct Prune {
    root: PathBuf,
    respect: bool,
    exclude: GlobList,
    skip_packages: bool,
}

fn rel_of(root: &Path, p: &Path) -> String {
    let rel = p.strip_prefix(root).unwrap_or(p);
    rel.to_string_lossy().replace('\\', "/")
}

impl Prune {
    fn keep_dir(&self, path: &Path, name: &str) -> bool {
        let lname = name.to_ascii_lowercase();
        if lname == ".git" {
            return false;
        }
        let rel = rel_of(&self.root, path);
        if self.respect {
            if SKIP_DIRS.contains(&lname.as_str()) {
                return false;
            }
            // Old-style NuGet `packages/` next to a .sln, and Kekenik's own portable cache.
            if self.skip_packages && lname == "packages" && !rel.contains('/') {
                return false;
            }
            if rel.eq_ignore_ascii_case("data/cache") {
                return false;
            }
        }
        !self.exclude.prunes_dir(&rel)
    }
}

fn has_solution(root: &Path) -> bool {
    std::fs::read_dir(root)
        .map(|rd| rd.flatten().any(|e| e.file_name().to_string_lossy().to_ascii_lowercase().ends_with(".sln")))
        .unwrap_or(false)
}

/// Runs the search on the calling (blocking) thread. `sink` receives batches.
pub fn run(plan: &Plan, cancel: &AtomicBool, mut sink: impl FnMut(Event)) -> Summary {
    let prune = Arc::new(Prune {
        root: plan.root.clone(),
        respect: plan.respect_gitignore,
        exclude: GlobList { seg: plan.exclude.seg.clone(), full: plan.exclude.full.clone() },
        skip_packages: plan.respect_gitignore && has_solution(&plan.root),
    });
    let mut wb = WalkBuilder::new(&plan.root);
    wb.hidden(false)
        .follow_links(false)
        .ignore(false)
        .git_ignore(plan.respect_gitignore)
        .git_global(false)
        .git_exclude(false)
        .parents(false)
        .require_git(false)
        .sort_by_file_path(|a, b| a.cmp(b));
    let p2 = prune.clone();
    wb.filter_entry(move |e| {
        if e.depth() == 0 || !e.file_type().is_some_and(|t| t.is_dir()) {
            return true;
        }
        p2.keep_dir(e.path(), &e.file_name().to_string_lossy())
    });

    let mut sum = Summary { status: Status::Done, files_scanned: 0, matches: 0, errors: 0 };
    let mut files: Vec<String> = Vec::new();
    let mut batch: Vec<MatchOut> = Vec::new();
    let mut last_flush = Instant::now();
    let mut spans: Vec<(usize, usize)> = Vec::new();
    let max_size = plan.max_file_size.clamp(1, HARD_MAX_FILE_SIZE);

    for entry in wb.build() {
        if cancel.load(Ordering::Relaxed) {
            sum.status = Status::Cancelled;
            break;
        }
        let ent = match entry {
            Ok(e) => e,
            Err(_) => {
                sum.errors += 1;
                continue;
            }
        };
        if !ent.file_type().is_some_and(|t| t.is_file()) {
            continue;
        }
        let rel = rel_of(&plan.root, ent.path());
        if !plan.exclude.is_empty() && plan.exclude.matches_file(&rel) {
            continue;
        }
        match plan.mode {
            Mode::Files => {
                sum.files_scanned += 1;
                files.push((plan.to_front)(ent.path()));
                if files.len() >= FILE_BATCH || (last_flush.elapsed() >= FLUSH_EVERY * 3 && !files.is_empty()) {
                    sink(Event::Files(std::mem::take(&mut files)));
                    last_flush = Instant::now();
                }
            }
            Mode::Text => {
                if !plan.include.is_empty() && !plan.include.matches_file(&rel) {
                    continue;
                }
                let Some(matcher) = plan.matcher.as_ref() else { continue };
                match scan_file(ent.path(), matcher, max_size, plan, cancel, sum.matches + batch.len(), &mut batch, &mut spans) {
                    Ok(true) => sum.files_scanned += 1,
                    Ok(false) => {} // skipped (binary / too large)
                    Err(_) => sum.errors += 1,
                }
                if sum.matches + batch.len() >= plan.max_results {
                    batch.truncate(plan.max_results.saturating_sub(sum.matches));
                    sum.matches += batch.len();
                    sink(Event::Matches(std::mem::take(&mut batch)));
                    sum.status = Status::Capped;
                    return sum;
                }
                if batch.len() >= MATCH_BATCH || (!batch.is_empty() && last_flush.elapsed() >= FLUSH_EVERY) {
                    sum.matches += batch.len();
                    sink(Event::Matches(std::mem::take(&mut batch)));
                    last_flush = Instant::now();
                }
            }
        }
    }
    if !files.is_empty() {
        sink(Event::Files(files));
    }
    if !batch.is_empty() {
        sum.matches += batch.len();
        sink(Event::Matches(batch));
    }
    sum
}

/// Returns Ok(true) when the file was searched, Ok(false) when it was skipped on purpose.
#[allow(clippy::too_many_arguments)]
fn scan_file(
    path: &Path,
    m: &LineMatcher,
    max_size: u64,
    plan: &Plan,
    cancel: &AtomicBool,
    already: usize,
    out: &mut Vec<MatchOut>,
    spans: &mut Vec<(usize, usize)>,
) -> std::io::Result<bool> {
    let mut f = File::open(path)?;
    let size = f.metadata()?.len();
    if size == 0 || size > max_size {
        return Ok(false);
    }
    let mut head = [0u8; BINARY_PROBE];
    let mut n = 0;
    while n < BINARY_PROBE {
        let r = f.read(&mut head[n..])?;
        if r == 0 {
            break;
        }
        n += r;
    }
    if head[..n].contains(&0) {
        return Ok(false);
    }
    let mut data = Vec::with_capacity(size as usize);
    data.extend_from_slice(&head[..n]);
    f.take(max_size + 1 - n as u64).read_to_end(&mut data)?;
    let text = String::from_utf8_lossy(&data);
    let text = text.strip_prefix('\u{feff}').unwrap_or(&text);
    let front = (plan.to_front)(path);

    for (i, raw) in text.split('\n').enumerate() {
        if i % 256 == 255 && cancel.load(Ordering::Relaxed) {
            break;
        }
        let line = raw.strip_suffix('\r').unwrap_or(raw);
        if line.is_empty() {
            continue;
        }
        m.find_all(line, spans);
        if spans.is_empty() {
            continue;
        }
        let ascii = line.is_ascii();
        let units = |s: &str| if ascii { s.len() } else { s.encode_utf16().count() };
        for &(s, e) in spans.iter() {
            let col0 = units(&line[..s]);
            let len = units(&line[s..e]);
            out.push(MatchOut {
                path: front.clone(),
                line: i as u32 + 1,
                column: col0 as u32 + 1,
                length: len as u32,
                preview: preview(line, ascii, col0, len),
            });
            if already + out.len() >= plan.max_results {
                return Ok(true);
            }
        }
    }
    Ok(true)
}

/// The whole line when it is short; otherwise the first 2000 units when the match is inside them,
/// else a window around the match (the column still refers to the real line).
fn preview(line: &str, ascii: bool, col0: usize, len: usize) -> String {
    let total = if ascii { line.len() } else { line.encode_utf16().count() };
    if total <= PREVIEW_UNITS {
        return line.to_string();
    }
    let (from, to) = if col0 + len <= PREVIEW_UNITS { (0, PREVIEW_UNITS) } else { (col0.saturating_sub(100), (col0 + len + 200).min(total)) };
    let mut units = 0usize;
    let mut s = String::new();
    for c in line.chars() {
        let w = c.len_utf16();
        if units >= from && units + w <= to {
            s.push(c);
        }
        units += w;
        if units >= to {
            break;
        }
    }
    s
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn front(p: &Path) -> String {
        p.to_string_lossy().replace('\\', "/")
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("kk-search-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn write(root: &Path, rel: &str, data: &[u8]) {
        let p = root.join(rel);
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, data).unwrap();
    }

    fn plan(root: &Path, pat: &str, regex: bool, cs: bool, ww: bool) -> Plan {
        Plan {
            root: root.to_path_buf(),
            mode: Mode::Text,
            matcher: Some(LineMatcher::new(pat, regex, cs, ww).unwrap()),
            include: GlobList::default(),
            exclude: GlobList::default(),
            respect_gitignore: true,
            max_results: 1000,
            max_file_size: DEFAULT_MAX_FILE_SIZE,
            to_front: front,
        }
    }

    fn collect(p: &Plan, cancel: &AtomicBool) -> (Vec<MatchOut>, Vec<String>, Summary) {
        let (mut m, mut f) = (Vec::new(), Vec::new());
        let s = run(p, cancel, |e| match e {
            Event::Matches(v) => m.extend(v),
            Event::Files(v) => f.extend(v),
        });
        (m, f, s)
    }

    fn setup(name: &str) -> PathBuf {
        let r = tmp(name);
        write(&r, "src/Program.cs", b"using System;\nclass Program { void Main() { Console.WriteLine(\"Hello\"); } }\r\n// hello again\n");
        write(&r, "src/Util.cs", "// h\u{e9}llo \u{1F600} hello\n".as_bytes());
        write(&r, "bin/Debug/out.cs", b"hello in bin\n");
        write(&r, "obj/x.cs", b"hello in obj\n");
        write(&r, "node_modules/p/index.js", b"hello in node_modules\n");
        write(&r, ".git/config", b"hello in git\n");
        write(&r, "data/cache/c.txt", b"hello cache\n");
        write(&r, "bin.dat", b"hello\0binary");
        write(&r, "README.md", b"nothing\nHELLO world\n");
        write(&r, "App.sln", b"hello sln\n");
        write(&r, "packages/a/b.txt", b"hello pkg\n");
        r
    }

    #[test]
    fn finds_text_with_defaults_ignored_and_binary_skipped() {
        let r = setup("basic");
        let (m, _, s) = collect(&plan(&r, "hello", false, false, false), &AtomicBool::new(false));
        let paths: Vec<_> = m.iter().map(|x| x.path.strip_prefix(&front(&r)).unwrap().to_string()).collect();
        assert!(paths.iter().all(|p| !p.contains("/bin/") && !p.contains("/obj/") && !p.contains("node_modules") && !p.contains(".git/") && !p.contains("data/cache") && !p.contains("packages/") && !p.contains("bin.dat")), "{paths:?}");
        assert!(paths.contains(&"/README.md".to_string()));
        assert_eq!(s.status, Status::Done);
        // stable order: sorted by path
        let mut sorted = paths.clone();
        sorted.sort();
        assert_eq!(paths, sorted);
        let prog = m.iter().find(|x| x.path.ends_with("src/Program.cs") && x.line == 3).unwrap();
        assert_eq!((prog.column, prog.length, prog.preview.as_str()), (4, 5, "// hello again"));
    }

    #[test]
    fn case_sensitivity_and_whole_word() {
        let r = setup("case");
        let (m, _, _) = collect(&plan(&r, "HELLO", false, true, false), &AtomicBool::new(false));
        assert_eq!(m.len(), 1);
        let (m, _, _) = collect(&plan(&r, "Hell", false, false, true), &AtomicBool::new(false));
        assert!(m.is_empty());
        let (m, _, _) = collect(&plan(&r, "Hello", false, false, true), &AtomicBool::new(false));
        assert!(m.iter().any(|x| x.path.ends_with("Program.cs") && x.line == 2));
    }

    #[test]
    fn utf16_columns() {
        let r = setup("utf16");
        let (m, _, _) = collect(&plan(&r, "hello", false, true, false), &AtomicBool::new(false));
        let u = m.iter().find(|x| x.path.ends_with("Util.cs")).unwrap();
        // "// h\u{e9}llo \u{1F600} hello": the second `hello` starts after 3 + 5 + 1 + 2(emoji) + 1 = 12 units -> col 13? (// =3, space=1... computed below)
        let line: Vec<u16> = "// h\u{e9}llo \u{1F600} hello".encode_utf16().collect();
        let want = line.len() - 5 + 1;
        assert_eq!(u.column as usize, want);
        assert_eq!(u.length, 5);
    }

    #[test]
    fn regex_include_exclude_and_errors() {
        let r = setup("globs");
        let mut p = plan(&r, r"Console\.\w+", true, true, false);
        p.include = GlobList::compile(&["**/*.cs".to_string()]).unwrap();
        let (m, _, _) = collect(&p, &AtomicBool::new(false));
        assert_eq!(m.len(), 1);
        p.exclude = GlobList::compile(&["src".to_string()]).unwrap();
        let (m, _, _) = collect(&p, &AtomicBool::new(false));
        assert!(m.is_empty());
        assert!(LineMatcher::new("(?<=a)b", true, true, false).is_err());
        assert!(LineMatcher::new("", false, true, false).is_err());
    }

    #[test]
    fn cancellation_and_cap() {
        let r = setup("cancel");
        let (m, _, s) = collect(&plan(&r, "hello", false, false, false), &AtomicBool::new(true));
        assert!(m.is_empty());
        assert_eq!(s.status, Status::Cancelled);
        let mut p = plan(&r, "hello", false, false, false);
        p.max_results = 2;
        let (m, _, s) = collect(&p, &AtomicBool::new(false));
        assert_eq!((m.len(), s.status), (2, Status::Capped));
    }

    #[test]
    fn file_listing_and_size_limit() {
        let r = setup("files");
        let mut p = plan(&r, "x", false, false, false);
        p.mode = Mode::Files;
        let (_, f, _) = collect(&p, &AtomicBool::new(false));
        assert!(f.iter().any(|x| x.ends_with("/src/Program.cs")));
        assert!(f.iter().all(|x| !x.contains("/obj/") && !x.contains(".git/")));
        let mut p = plan(&r, "hello", false, false, false);
        p.max_file_size = 5;
        let (m, _, _) = collect(&p, &AtomicBool::new(false));
        assert!(m.is_empty());
    }

    #[test]
    fn gitignore_is_honoured_without_a_repo() {
        let r = tmp("gitignore");
        write(&r, ".gitignore", b"generated/\n*.log\n");
        write(&r, "generated/a.txt", b"needle\n");
        write(&r, "x.log", b"needle\n");
        write(&r, "keep.txt", b"needle\n");
        let (m, _, _) = collect(&plan(&r, "needle", false, false, false), &AtomicBool::new(false));
        assert_eq!(m.len(), 1);
        let mut p = plan(&r, "needle", false, false, false);
        p.respect_gitignore = false;
        let (m, _, _) = collect(&p, &AtomicBool::new(false));
        assert_eq!(m.len(), 3);
    }

    #[test]
    fn long_line_preview_is_bounded() {
        let r = tmp("long");
        let line = format!("{}needle{}", "a".repeat(5000), "b".repeat(5000));
        write(&r, "min.js", line.as_bytes());
        let (m, _, _) = collect(&plan(&r, "needle", false, true, false), &AtomicBool::new(false));
        assert_eq!(m[0].column, 5001);
        assert!(m[0].preview.len() <= 400 && m[0].preview.contains("needle"));
    }
}
