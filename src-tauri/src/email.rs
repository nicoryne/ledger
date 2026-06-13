use crate::database::{Database, EmailRecord, EmailSummary, EmailAttachment};
use serde::{Deserialize, Serialize};
use tauri::{State, Manager};
use base64::Engine;

/// Result of a poll operation.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PollResult {
    pub new_emails: usize,
    pub total_fetched: usize,
    pub errors: Vec<String>,
}

/// Tauri command: poll emails from IMAP and store in SQLite.
///
/// This is a simplified synchronous IMAP fetch that:
/// 1. Reads credentials from the store
/// 2. Connects to IMAP via TLS
/// 3. Fetches recent messages from INBOX
/// 4. Parses and inserts into SQLite
///
/// Note: Full async-imap integration requires a tokio runtime.
/// For Phase 2, we use a blocking approach via tokio::task::spawn_blocking.
#[tauri::command]
pub async fn poll_emails(
    app: tauri::AppHandle,
    db: State<'_, Database>,
    folder: Option<String>,
) -> Result<PollResult, String> {
    // 1. Get stored credentials
    let creds = crate::credentials::get_credentials(app.clone()).await?
        .ok_or_else(|| "No email credentials configured. Please set up your email in Integrations.".to_string())?;

    // 2. Connect to IMAP and fetch
    let imap_host = creds.imap_host.clone();
    let imap_port = creds.imap_port;
    let username = creds.username.clone();
    let password = creds.password.clone();
    let is_oauth = creds.is_oauth.unwrap_or(false);

    // Use spawn_blocking for the synchronous IMAP operation
    let folder_str = folder.unwrap_or_else(|| "INBOX".to_string());
    
    let fetch_result = tokio::task::spawn_blocking({
        let app_handle = app.clone();
        let imap_host = imap_host.clone();
        let username = username.clone();
        let password = password.clone();
        let folder_str_clone = folder_str.clone();
        move || {
            let app_data_dir = app_handle.path().app_data_dir().unwrap_or_else(|_| std::env::temp_dir());
            let attach_dir = app_data_dir.join("attachments");
            std::fs::create_dir_all(&attach_dir).ok();
            
            fetch_imap_emails(&imap_host, imap_port, &username, &password, is_oauth, &folder_str_clone, attach_dir)
        }
    })
    .await
    .map_err(|e| format!("Task join error: {}", e))?;

    let raw_emails = fetch_result?;

    // 3. Insert into database
    let mut new_count = 0;
    let mut errors = Vec::new();

    for email in &raw_emails {
        match db.insert_email(
            &email.message_id,
            &email.from_addr,
            &email.to_addr,
            &email.subject,
            &email.body_text,
            email.body_html.as_deref(),
            &email.date,
            &folder_str,
            email.is_starred,
            &email.attachments,
        ) {
            Ok(id) => {
                if id > 0 {
                    new_count += 1;
                }
            }
            Err(e) => errors.push(format!("Failed to insert email: {}", e)),
        }
    }

    Ok(PollResult {
        new_emails: new_count,
        total_fetched: raw_emails.len(),
        errors,
    })
}

/// Tauri command: get email summaries from the local database.
#[tauri::command]
pub async fn get_emails(
    db: State<'_, Database>,
    folder: String,
    limit: Option<i64>,
    offset: Option<i64>,
) -> Result<Vec<EmailSummary>, String> {
    db.get_email_summaries(&folder, limit.unwrap_or(50), offset.unwrap_or(0))
}

/// Tauri command: get a single email by ID.
#[tauri::command]
pub async fn get_email_by_id(
    db: State<'_, Database>,
    id: i64,
) -> Result<Option<EmailRecord>, String> {
    db.get_email_by_id(id)
}

/// Tauri command: search emails by text query.
#[tauri::command]
pub async fn search_emails(
    db: State<'_, Database>,
    query: String,
    limit: Option<i64>,
) -> Result<Vec<EmailSummary>, String> {
    db.search_emails(&query, limit.unwrap_or(20))
}

/// Tauri command: get email count for a folder.
#[tauri::command]
pub async fn get_email_count(db: State<'_, Database>, folder: String) -> Result<i64, String> {
    db.get_email_count(&folder)
}

/// Tauri command: send an email via Gmail API using OAuth token.
#[tauri::command]
pub async fn send_email(
    app: tauri::AppHandle,
    to: String,
    subject: String,
    body: String,
) -> Result<(), String> {
    // 1. Get credentials
    let creds = crate::credentials::get_credentials(app).await?
        .ok_or("No email credentials configured.")?;

    if creds.is_oauth != Some(true) {
        return Err("Sending email is currently only supported via OAuth integration.".to_string());
    }

    let access_token = creds.password;
    let from_addr = creds.email;

    // 2. Construct RFC 2822 raw email
    let raw_email = format!(
        "From: {}\r\nTo: {}\r\nSubject: {}\r\n\r\n{}",
        from_addr, to, subject, body
    );

    // 3. Encode to Base64URL
    let encoded = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(raw_email.as_bytes());

    // 4. Send via Gmail API
    let client = reqwest::Client::new();
    let res = client
        .post("https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send")
        .bearer_auth(access_token)
        .json(&serde_json::json!({
            "raw": encoded
        }))
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !res.status().is_success() {
        let err_text = res.text().await.unwrap_or_default();
        return Err(format!("Gmail API failed to send: {}", err_text));
    }

    Ok(())
}

// ── Internal IMAP fetch ──────────────────────────────────────────────

/// Raw parsed email for insertion.
struct RawEmail {
    message_id: String,
    from_addr: String,
    to_addr: String,
    subject: String,
    body_text: String,
    body_html: Option<String>,
    date: String,
    is_starred: bool,
    attachments: Vec<EmailAttachment>,
}

struct XOAuth2 {
    user: String,
    access_token: String,
}

impl imap::Authenticator for XOAuth2 {
    type Response = Vec<u8>;
    #[allow(unused_variables)]
    fn process(&self, data: &[u8]) -> Self::Response {
        format!(
            "user={}\x01auth=Bearer {}\x01\x01",
            self.user, self.access_token
        )
        .into_bytes()
    }
}

/// Connect to IMAP and fetch recent emails (blocking).
fn fetch_imap_emails(
    host: &str,
    port: u16,
    username: &str,
    password: &str,
    is_oauth: bool,
    folder: &str,
    attach_dir: std::path::PathBuf,
) -> Result<Vec<RawEmail>, String> {
    // Build TLS connector
    let tls = native_tls::TlsConnector::new().map_err(|e| format!("TLS error: {}", e))?;

    // Connect to IMAP server with TLS
    let client = imap::connect((host, port), host, &tls)
        .map_err(|e| format!("IMAP connection error: {}", e))?;

    // Login
    let mut session = if is_oauth {
        client
            .authenticate(
                "XOAUTH2",
                &XOAuth2 {
                    user: username.to_string(),
                    access_token: password.to_string(),
                },
            )
            .map_err(|e| format!("IMAP XOAUTH2 error: {}", e.0))?
    } else {
        client
            .login(username, password)
            .map_err(|e| format!("IMAP login error: {}", e.0))?
    };

    // Select folder
    let mailbox = session
        .select(folder)
        .map_err(|e| format!("IMAP select error: {}", e))?;

    let total = mailbox.exists;
    if total == 0 {
        session.logout().ok();
        return Ok(Vec::new());
    }

    // Fetch last 200 messages (or all if less than 200)
    let start = if total > 200 { total - 199 } else { 1 };
    let range = format!("{}:{}", start, total);

    let messages = session
        .fetch(&range, "RFC822")
        .map_err(|e| format!("IMAP fetch error: {}", e))?;

    let mut emails = Vec::new();

    for message in messages.iter() {
        let is_starred = message.flags().iter().any(|f| match f {
            imap::types::Flag::Flagged => true,
            _ => false,
        });

        if let Some(body) = message.body() {
            match mailparse::parse_mail(body) {
                Ok(parsed) => {
                    let headers = &parsed.headers;

                    let message_id = headers
                        .iter()
                        .find(|h| h.get_key().to_lowercase() == "message-id")
                        .map(|h| h.get_value())
                        .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());

                    let from = headers
                        .iter()
                        .find(|h| h.get_key().to_lowercase() == "from")
                        .map(|h| h.get_value())
                        .unwrap_or_default();

                    let to = headers
                        .iter()
                        .find(|h| h.get_key().to_lowercase() == "to")
                        .map(|h| h.get_value())
                        .unwrap_or_default();

                    let subject = headers
                        .iter()
                        .find(|h| h.get_key().to_lowercase() == "subject")
                        .map(|h| h.get_value())
                        .unwrap_or_default();

                    let date_str = headers
                        .iter()
                        .find(|h| h.get_key().to_lowercase() == "date")
                        .map(|h| h.get_value())
                        .unwrap_or_default();

                    let date = match chrono::DateTime::parse_from_rfc2822(&date_str) {
                        Ok(dt) => dt.to_rfc3339(),
                        Err(_) => date_str,
                    };

                    // Extract bodies recursively
                    let mut body_text = String::new();
                    let mut body_html = None;
                    let mut attachments = Vec::new();

                    fn extract_parts(part: &mailparse::ParsedMail, text: &mut String, html: &mut Option<String>, attachments: &mut Vec<EmailAttachment>, attach_dir: &std::path::PathBuf) {
                        let mime = part.ctype.mimetype.to_lowercase();
                        let disposition = part.headers.iter().find(|h| h.get_key().to_lowercase() == "content-disposition").map(|h| h.get_value().to_lowercase()).unwrap_or_default();
                        
                        // Check if it's an attachment
                        let is_attachment = disposition.starts_with("attachment") || (part.ctype.params.get("name").is_some());
                        
                        if is_attachment {
                            let filename = part.ctype.params.get("name").cloned()
                                .or_else(|| {
                                    // try to parse from content-disposition
                                    if disposition.contains("filename=") {
                                        disposition.split("filename=").nth(1).map(|s| s.trim_matches('"').to_string())
                                    } else {
                                        None
                                    }
                                })
                                .unwrap_or_else(|| "unnamed_attachment".to_string());
                                
                            if let Ok(content) = part.get_body_raw() {
                                let local_path = attach_dir.join(format!("{}_{}", uuid::Uuid::new_v4(), filename));
                                if std::fs::write(&local_path, &content).is_ok() {
                                    attachments.push(EmailAttachment {
                                        id: 0,
                                        filename,
                                        mime_type: mime.clone(),
                                        size_bytes: content.len() as i64,
                                        local_path: Some(local_path.to_string_lossy().to_string()),
                                    });
                                }
                            }
                        } else if mime.starts_with("multipart/") {
                            for sub in &part.subparts {
                                extract_parts(sub, text, html, attachments, attach_dir);
                            }
                        } else if mime == "text/plain" {
                            if let Ok(content) = part.get_body() {
                                if !text.is_empty() {
                                    text.push_str("\n\n");
                                }
                                text.push_str(&content);
                            }
                        } else if mime == "text/html" {
                            if let Ok(content) = part.get_body() {
                                if html.is_none() {
                                    *html = Some(content);
                                }
                            }
                        }
                    }
                    extract_parts(&parsed, &mut body_text, &mut body_html, &mut attachments, &attach_dir);

                    if body_text.is_empty() && parsed.subparts.is_empty() {
                        body_text = parsed.get_body().unwrap_or_default();
                    }

                    // If we only got HTML, strip tags for a plaintext fallback
                    if body_text.trim().is_empty() && body_html.is_some() {
                        let html_str = body_html.as_ref().unwrap();
                        let no_br = html_str.replace("<br>", "\n").replace("<br/>", "\n").replace("<br />", "\n");
                        let mut plain = String::new();
                        let mut in_tag = false;
                        for c in no_br.chars() {
                            if c == '<' {
                                in_tag = true;
                            } else if c == '>' {
                                in_tag = false;
                            } else if !in_tag {
                                plain.push(c);
                            }
                        }
                        body_text = plain.replace("&nbsp;", " ").trim().to_string();
                    }

                    emails.push(RawEmail {
                        message_id,
                        from_addr: from,
                        to_addr: to,
                        subject,
                        body_text,
                        body_html,
                        date,
                        is_starred,
                        attachments,
                    });
                }
                Err(_) => continue,
            }
        }
    }

    session.logout().ok();
    Ok(emails)
}
