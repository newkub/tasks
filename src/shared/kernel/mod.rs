//! Shared error type and `Result` alias for the whole crate.

/// Crate-wide error.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// Underlying I/O failure.
    #[error("io error: {0}")]
    Io(#[from] std::io::Error),

    /// Terminal/UI failure.
    #[error("ui error: {0}")]
    Ui(String),
}

/// Crate-wide result alias.
pub type Result<T> = std::result::Result<T, Error>;
