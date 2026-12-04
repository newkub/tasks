//! Input validation — pure rules shared by use cases before persisting.

/// Max lengths for user-supplied values.
pub const MAX_TITLE: usize = 200;
/// Max length for notes/description.
pub const MAX_NOTES: usize = 4000;
/// Due date must look like `YYYY-MM-DD` when set.
pub const MAX_DUE: usize = 10;

/// Task title: non-empty, trimmed, capped at [`MAX_TITLE`].
pub fn title(raw: &str) -> Result<String, String> {
    let t = raw.trim();
    if t.is_empty() {
        return Err("title is empty".into());
    }
    if t.chars().count() > MAX_TITLE {
        return Err(format!("title too long (max {MAX_TITLE})"));
    }
    Ok(t.to_string())
}

/// Notes/description: trimmed, capped at [`MAX_NOTES`].
pub fn notes(raw: &str) -> Result<String, String> {
    let t = raw.trim();
    if t.chars().count() > MAX_NOTES {
        return Err(format!("notes too long (max {MAX_NOTES})"));
    }
    Ok(t.to_string())
}

/// Due date: empty (clears) or `YYYY-MM-DD`-shaped.
pub fn due(raw: &str) -> Result<String, String> {
    let t = raw.trim();
    if t.is_empty() {
        return Ok(String::new());
    }
    let ok = t.len() == MAX_DUE
        && t.chars().enumerate().all(|(i, c)| {
            if i == 4 || i == 7 {
                c == '-'
            } else {
                c.is_ascii_digit()
            }
        });
    if ok {
        Ok(t.to_string())
    } else {
        Err("due must be YYYY-MM-DD (empty clears)".into())
    }
}

/// Setting key: dotted lowercase identifier (`ui.mouse`).
pub fn setting_key(raw: &str) -> Result<String, String> {
    let t = raw.trim();
    let ok = !t.is_empty()
        && t.chars().all(|c| {
            c.is_ascii_lowercase() || c.is_ascii_digit() || c == '.' || c == '_' || c == '-'
        });
    if ok {
        Ok(t.to_string())
    } else {
        Err("invalid setting key".into())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn title_rules() {
        assert!(title("  fix bug  ").unwrap() == "fix bug");
        assert!(title("").is_err());
        assert!(title(&"x".repeat(MAX_TITLE + 1)).is_err());
    }

    #[test]
    fn due_rules() {
        assert_eq!(due("").unwrap(), "");
        assert_eq!(due("2026-11-30").unwrap(), "2026-11-30");
        assert!(due("tomorrow").is_err());
        assert!(due("2026-1-1").is_err());
    }

    #[test]
    fn key_rules() {
        assert!(setting_key("ui.mouse").is_ok());
        assert!(setting_key("Bad Key").is_err());
    }
}
