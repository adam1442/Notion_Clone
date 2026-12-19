//! Windows Job Object with `JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE`.
//!
//! * `init()` creates the job and (best effort) assigns the app process itself, so every
//!   descendant - including children spawned before an explicit `assign_pid` - is covered.
//! * `assign_pid(pid)` explicitly adds a spawned child (idempotent; a no-op if it is already a member).
//! * The job handle is never closed by us: when the app exits (cleanly, crash or Task Manager kill)
//!   the OS closes it and kills every remaining member.
//!
//! Limitations: pre-Windows-8 cannot nest jobs (not a target); a child that is created with
//! `CREATE_BREAKAWAY_FROM_JOB` escapes; Linux/macOS builds are no-ops.

#[cfg(windows)]
mod imp {
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};
    use std::ptr::null;
    use std::sync::OnceLock;

    use windows_sys::Win32::Foundation::{CloseHandle, GetLastError, HANDLE};
    use windows_sys::Win32::System::JobObjects::{
        AssignProcessToJobObject, CreateJobObjectW, JobObjectExtendedLimitInformation, SetInformationJobObject,
        JOBOBJECT_EXTENDED_LIMIT_INFORMATION, JOB_OBJECT_LIMIT_BREAKAWAY_OK, JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE,
    };
    use windows_sys::Win32::System::Threading::{GetCurrentProcess, OpenProcess, PROCESS_SET_QUOTA, PROCESS_TERMINATE};

    struct JobHandle(HANDLE);
    // A job HANDLE is just a kernel object id; it is safe to share between threads.
    unsafe impl Send for JobHandle {}
    unsafe impl Sync for JobHandle {}

    static JOB: OnceLock<JobHandle> = OnceLock::new();

    pub fn init() -> Result<(), String> {
        if JOB.get().is_some() {
            return Ok(());
        }
        unsafe {
            let job = CreateJobObjectW(null(), null());
            if job.is_null() {
                return Err(format!("CreateJobObjectW failed (error {})", GetLastError()));
            }
            let mut info: JOBOBJECT_EXTENDED_LIMIT_INFORMATION = zeroed();
            info.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_BREAKAWAY_OK; // breakaway only with an explicit CREATE_BREAKAWAY_FROM_JOB (update helper)
            let ok = SetInformationJobObject(
                job,
                JobObjectExtendedLimitInformation,
                &info as *const _ as *const c_void,
                size_of::<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>() as u32,
            );
            if ok == 0 {
                let err = GetLastError();
                CloseHandle(job);
                return Err(format!("SetInformationJobObject failed (error {err})"));
            }
            if AssignProcessToJobObject(job, GetCurrentProcess()) == 0 {
                // Typically ERROR_ACCESS_DENIED when launched inside a non-nestable job. Children are
                // still assigned one by one in `assign_pid`.
                log::warn!("job: could not assign the app process to the job (error {})", GetLastError());
            }
            let _ = JOB.set(JobHandle(job));
        }
        Ok(())
    }

    pub fn assign_pid(pid: u32) -> Result<(), String> {
        let Some(job) = JOB.get() else {
            return Err("job object not initialised".to_string());
        };
        unsafe {
            let h = OpenProcess(PROCESS_SET_QUOTA | PROCESS_TERMINATE, 0, pid);
            if h.is_null() {
                return Err(format!("OpenProcess({pid}) failed (error {})", GetLastError()));
            }
            let ok = AssignProcessToJobObject(job.0, h);
            let err = GetLastError();
            CloseHandle(h);
            if ok == 0 {
                return Err(format!("AssignProcessToJobObject({pid}) failed (error {err})"));
            }
        }
        Ok(())
    }
}

#[cfg(not(windows))]
mod imp {
    pub fn init() -> Result<(), String> {
        Ok(())
    }
    pub fn assign_pid(_pid: u32) -> Result<(), String> {
        Ok(())
    }
}

/// Creates the kill-on-close job (call once, early in `run`).
pub fn init() -> Result<(), String> {
    imp::init()
}

/// Adds an application-owned child process (spawned process, PTY child, language server) to the job.
/// Failure is non-fatal for callers: log it and continue.
pub fn assign_pid(pid: u32) -> Result<(), String> {
    imp::assign_pid(pid)
}
