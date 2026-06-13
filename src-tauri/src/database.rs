use rusqlite::{params, Connection};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::Manager;

/// An email attachment
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmailAttachment {
    pub id: i64,
    pub filename: String,
    pub mime_type: String,
    pub size_bytes: i64,
    pub local_path: Option<String>,
}

/// A single email record stored in the local SQLite database.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmailRecord {
    pub id: i64,
    pub message_id: String,
    pub from_addr: String,
    pub to_addr: String,
    pub subject: String,
    pub body_text: String,
    pub body_html: Option<String>,
    pub date: String,
    pub folder: String,
    pub is_read: bool,
    pub is_starred: bool,
    pub created_at: String,
    pub attachments: Vec<EmailAttachment>,
}

/// Summary for list views (excludes full body).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EmailSummary {
    pub id: i64,
    pub message_id: String,
    pub from_addr: String,
    pub subject: String,
    pub date: String,
    pub folder: String,
    pub is_read: bool,
    pub is_starred: bool,
    pub snippet: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct IndexedDirectory {
    pub path: String,
    pub last_indexed_at: String,
}

/// Thread-safe database wrapper.
pub struct Database {
    pub conn: Mutex<Connection>,
}

impl Database {
    /// Open (or create) the SQLite database at the given path.
    pub fn new(db_path: &PathBuf) -> Result<Self, String> {
        // Ensure parent directory exists
        if let Some(parent) = db_path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }

        let conn = Connection::open(db_path).map_err(|e| e.to_string())?;

        // Enable WAL mode for better concurrent read performance
        conn.execute_batch("PRAGMA journal_mode=WAL;")
            .map_err(|e| e.to_string())?;

        Ok(Database {
            conn: Mutex::new(conn),
        })
    }

    /// Run initial schema migrations.
    pub fn migrate(&self) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;

        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS emails (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                message_id  TEXT NOT NULL UNIQUE,
                from_addr   TEXT NOT NULL DEFAULT '',
                to_addr     TEXT NOT NULL DEFAULT '',
                subject     TEXT NOT NULL DEFAULT '',
                body_text   TEXT NOT NULL DEFAULT '',
                body_html   TEXT,
                date        TEXT NOT NULL DEFAULT '',
                folder      TEXT NOT NULL DEFAULT 'INBOX',
                is_read     INTEGER NOT NULL DEFAULT 0,
                is_starred  INTEGER NOT NULL DEFAULT 0,
                is_processed_by_radar INTEGER NOT NULL DEFAULT 0,
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_emails_date ON emails(date DESC);
            CREATE INDEX IF NOT EXISTS idx_emails_folder ON emails(folder);
            CREATE INDEX IF NOT EXISTS idx_emails_message_id ON emails(message_id);
            ",
        )
        .map_err(|e| e.to_string())?;

        // Migration for existing databases
        let _ = conn.execute("ALTER TABLE emails ADD COLUMN is_starred INTEGER NOT NULL DEFAULT 0", []);
        let _ = conn.execute("ALTER TABLE emails ADD COLUMN is_processed_by_radar INTEGER NOT NULL DEFAULT 0", []);
        let _ = conn.execute("ALTER TABLE conversations ADD COLUMN core_memory TEXT NOT NULL DEFAULT ''", []);

        conn.execute_batch(
            "
            CREATE TABLE IF NOT EXISTS email_attachments (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                email_id    INTEGER NOT NULL REFERENCES emails(id) ON DELETE CASCADE,
                filename    TEXT NOT NULL,
                mime_type   TEXT NOT NULL DEFAULT '',
                size_bytes  INTEGER NOT NULL DEFAULT 0,
                local_path  TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_attachments_email ON email_attachments(email_id);

            CREATE TABLE IF NOT EXISTS conversations (
                id          TEXT PRIMARY KEY,
                title       TEXT NOT NULL DEFAULT 'New Conversation',
                core_memory TEXT NOT NULL DEFAULT '',
                created_at  TEXT NOT NULL DEFAULT (datetime('now')),
                updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_conversations_updated
                ON conversations(updated_at DESC);

            CREATE TABLE IF NOT EXISTS messages (
                id              TEXT PRIMARY KEY,
                conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
                role            TEXT NOT NULL CHECK(role IN ('user', 'assistant')),
                content         TEXT NOT NULL,
                timestamp       TEXT NOT NULL,
                created_at      TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_messages_conversation
                ON messages(conversation_id, created_at ASC);

            CREATE TABLE IF NOT EXISTS entities (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                source_id   TEXT NOT NULL,
                source_type TEXT NOT NULL,
                entity_type TEXT NOT NULL,
                entity_value TEXT NOT NULL,
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            );

            CREATE INDEX IF NOT EXISTS idx_entities_source ON entities(source_id, source_type);
            CREATE INDEX IF NOT EXISTS idx_entities_type ON entities(entity_type);

            CREATE TABLE IF NOT EXISTS user_profile (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                fact        TEXT NOT NULL UNIQUE,
                created_at  TEXT NOT NULL DEFAULT (datetime('now'))
            );
            CREATE TABLE IF NOT EXISTS indexed_directories (
                path          TEXT PRIMARY KEY,
                last_indexed_at TEXT NOT NULL DEFAULT (datetime('now'))
            );
            ",
        )
        .map_err(|e| e.to_string())?;

        Ok(())
    }

    pub fn get_unprocessed_emails(&self, limit: usize) -> Result<Vec<EmailRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, message_id, from_addr, to_addr, subject, body_text, body_html, date, folder, is_read, is_starred, created_at
                 FROM emails
                 WHERE is_processed_by_radar = 0
                 ORDER BY date DESC
                 LIMIT ?"
            )
            .map_err(|e| e.to_string())?;

        let email_iter = stmt
            .query_map(params![limit as i64], |row| {
                Ok(EmailRecord {
                    id: row.get(0)?,
                    message_id: row.get(1)?,
                    from_addr: row.get(2)?,
                    to_addr: row.get(3)?,
                    subject: row.get(4)?,
                    body_text: row.get(5)?,
                    body_html: row.get(6)?,
                    date: row.get(7)?,
                    folder: row.get(8)?,
                    is_read: row.get(9)?,
                    is_starred: row.get(10)?,
                    created_at: row.get(11)?,
                    attachments: vec![], // simplified
                })
            })
            .map_err(|e| e.to_string())?;

        let mut emails = Vec::new();
        for email in email_iter {
            if let Ok(e) = email {
                emails.push(e);
            }
        }
        Ok(emails)
    }

    pub fn mark_email_processed(&self, id: i64) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("UPDATE emails SET is_processed_by_radar = 1 WHERE id = ?", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Insert a new email (or ignore if message_id already exists).
    pub fn insert_email(
        &self,
        message_id: &str,
        from_addr: &str,
        to_addr: &str,
        subject: &str,
        body_text: &str,
        body_html: Option<&str>,
        date: &str,
        folder: &str,
        is_starred: bool,
        attachments: &[EmailAttachment],
    ) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        
        let starred_int = if is_starred { 1 } else { 0 };

        conn.execute(
            "INSERT INTO emails (message_id, from_addr, to_addr, subject, body_text, body_html, date, folder, is_starred)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
             ON CONFLICT(message_id) DO UPDATE SET
                from_addr = excluded.from_addr,
                to_addr = excluded.to_addr,
                subject = excluded.subject,
                body_text = excluded.body_text,
                body_html = excluded.body_html,
                date = excluded.date,
                folder = excluded.folder,
                is_starred = excluded.is_starred",
            params![message_id, from_addr, to_addr, subject, body_text, body_html, date, folder, starred_int],
        )
        .map_err(|e| e.to_string())?;

        let id = conn.last_insert_rowid();

        for att in attachments {
            conn.execute(
                "INSERT INTO email_attachments (email_id, filename, mime_type, size_bytes, local_path)
                 VALUES (?1, ?2, ?3, ?4, ?5)",
                params![id, att.filename, att.mime_type, att.size_bytes, att.local_path],
            ).map_err(|e| e.to_string())?;
        }

        Ok(id)
    }

    /// Get email summaries with pagination.
    pub fn get_email_summaries(
        &self,
        folder: &str,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<EmailSummary>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, message_id, from_addr, subject, date, folder, is_read, body_text, is_starred
                 FROM emails
                 WHERE folder = ?1
                 ORDER BY is_starred DESC, date DESC
                 LIMIT ?2 OFFSET ?3",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![folder, limit, offset], |row| {
                let body: String = row.get(7)?;
                let snippet = body.chars().take(120).collect::<String>();
                Ok(EmailSummary {
                    id: row.get(0)?,
                    message_id: row.get(1)?,
                    from_addr: row.get(2)?,
                    subject: row.get(3)?,
                    date: row.get(4)?,
                    folder: row.get(5)?,
                    is_read: row.get::<_, i32>(6)? != 0,
                    is_starred: row.get::<_, i32>(8)? != 0,
                    snippet,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut summaries = Vec::new();
        for row in rows {
            summaries.push(row.map_err(|e| e.to_string())?);
        }
        Ok(summaries)
    }

    /// Get a single email by ID (full content).
    pub fn get_email_by_id(&self, id: i64) -> Result<Option<EmailRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, message_id, from_addr, to_addr, subject, body_text, body_html, date, folder, is_read, created_at, is_starred
                 FROM emails WHERE id = ?1",
            )
            .map_err(|e| e.to_string())?;

        let result = stmt
            .query_row(params![id], |row| {
                Ok(EmailRecord {
                    id: row.get(0)?,
                    message_id: row.get(1)?,
                    from_addr: row.get(2)?,
                    to_addr: row.get(3)?,
                    subject: row.get(4)?,
                    body_text: row.get(5)?,
                    body_html: row.get(6)?,
                    date: row.get(7)?,
                    folder: row.get(8)?,
                    is_read: row.get::<_, i32>(9)? != 0,
                    created_at: row.get(10)?,
                    is_starred: row.get::<_, i32>(11)? != 0,
                    attachments: Vec::new(), // Populated below
                })
            })
            .ok();

        if let Some(mut email) = result {
            let mut att_stmt = conn.prepare(
                "SELECT id, filename, mime_type, size_bytes, local_path FROM email_attachments WHERE email_id = ?1"
            ).map_err(|e| e.to_string())?;
            let att_rows = att_stmt.query_map(params![id], |row| {
                Ok(EmailAttachment {
                    id: row.get(0)?,
                    filename: row.get(1)?,
                    mime_type: row.get(2)?,
                    size_bytes: row.get(3)?,
                    local_path: row.get(4)?,
                })
            }).map_err(|e| e.to_string())?;
            
            for att in att_rows {
                if let Ok(a) = att {
                    email.attachments.push(a);
                }
            }
            Ok(Some(email))
        } else {
            Ok(None)
        }
    }

    /// Search emails by subject or body content.
    pub fn search_emails(&self, query: &str, limit: i64) -> Result<Vec<EmailSummary>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let search_term = format!("%{}%", query);
        let mut stmt = conn
            .prepare(
                "SELECT id, message_id, from_addr, subject, date, folder, is_read, body_text, is_starred
                 FROM emails
                 WHERE subject LIKE ?1 OR body_text LIKE ?1 OR from_addr LIKE ?1
                 ORDER BY date DESC
                 LIMIT ?2",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![search_term, limit], |row| {
                let body: String = row.get(7)?;
                let snippet = body.chars().take(120).collect::<String>();
                Ok(EmailSummary {
                    id: row.get(0)?,
                    message_id: row.get(1)?,
                    from_addr: row.get(2)?,
                    subject: row.get(3)?,
                    date: row.get(4)?,
                    folder: row.get(5)?,
                    is_read: row.get::<_, i32>(6)? != 0,
                    is_starred: row.get::<_, i32>(8)? != 0,
                    snippet,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut summaries = Vec::new();
        for row in rows {
            summaries.push(row.map_err(|e| e.to_string())?);
        }
        Ok(summaries)
    }

    /// Get total email count for a folder.
    pub fn get_email_count(&self, folder: &str) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let count: i64 = conn
            .query_row(
                "SELECT COUNT(*) FROM emails WHERE folder = ?1",
                params![folder],
                |row| row.get(0),
            )
            .map_err(|e| e.to_string())?;
        Ok(count)
    }

    // ── Conversation methods ─────────────────────────────────────────

    /// Create a new conversation.
    pub fn create_conversation(&self, id: &str, title: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO conversations (id, title) VALUES (?1, ?2)",
            params![id, title],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn update_conversation_core_memory(&self, id: &str, core_memory: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE conversations SET core_memory = ?1 WHERE id = ?2",
            params![core_memory, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn get_conversation_core_memory(&self, id: &str) -> Result<String, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mem: String = conn.query_row(
            "SELECT core_memory FROM conversations WHERE id = ?1",
            params![id],
            |row| row.get(0),
        ).unwrap_or_default();
        Ok(mem)
    }

    /// List conversations with message count, ordered by most recently updated.
    pub fn list_conversations(
        &self,
        limit: i64,
        offset: i64,
    ) -> Result<Vec<ConversationSummary>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT c.id, c.title, c.core_memory, c.created_at, c.updated_at,
                        (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id) as message_count
                 FROM conversations c
                 ORDER BY c.updated_at DESC
                 LIMIT ?1 OFFSET ?2",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![limit, offset], |row| {
                Ok(ConversationSummary {
                    id: row.get(0)?,
                    title: row.get(1)?,
                    core_memory: row.get(2)?,
                    created_at: row.get(3)?,
                    updated_at: row.get(4)?,
                    message_count: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut conversations = Vec::new();
        for row in rows {
            conversations.push(row.map_err(|e| e.to_string())?);
        }
        Ok(conversations)
    }

    /// Get all messages for a conversation, ordered chronologically.
    pub fn get_conversation_messages(
        &self,
        conversation_id: &str,
    ) -> Result<Vec<MessageRecord>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare(
                "SELECT id, conversation_id, role, content, timestamp, created_at
                 FROM messages
                 WHERE conversation_id = ?1
                 ORDER BY created_at ASC",
            )
            .map_err(|e| e.to_string())?;

        let rows = stmt
            .query_map(params![conversation_id], |row| {
                Ok(MessageRecord {
                    id: row.get(0)?,
                    conversation_id: row.get(1)?,
                    role: row.get(2)?,
                    content: row.get(3)?,
                    timestamp: row.get(4)?,
                    created_at: row.get(5)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut messages = Vec::new();
        for row in rows {
            messages.push(row.map_err(|e| e.to_string())?);
        }
        Ok(messages)
    }

    /// Insert a message and update the conversation's updated_at timestamp.
    pub fn insert_message(
        &self,
        id: &str,
        conversation_id: &str,
        role: &str,
        content: &str,
        timestamp: &str,
    ) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO messages (id, conversation_id, role, content, timestamp)
             VALUES (?1, ?2, ?3, ?4, ?5)",
            params![id, conversation_id, role, content, timestamp],
        )
        .map_err(|e| e.to_string())?;

        // Touch the conversation's updated_at
        conn.execute(
            "UPDATE conversations SET updated_at = datetime('now') WHERE id = ?1",
            params![conversation_id],
        )
        .map_err(|e| e.to_string())?;

        Ok(())
    }

    /// Rename a conversation.
    pub fn rename_conversation(&self, id: &str, title: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "UPDATE conversations SET title = ?1, updated_at = datetime('now') WHERE id = ?2",
            params![title, id],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Delete a conversation (cascades to messages).
    pub fn delete_conversation(&self, id: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        // Manually delete messages first since SQLite CASCADE requires PRAGMA foreign_keys=ON
        conn.execute(
            "DELETE FROM messages WHERE conversation_id = ?1",
            params![id],
        )
        .map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM conversations WHERE id = ?1", params![id])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    /// Get total conversation count.
    pub fn get_conversation_count(&self) -> Result<i64, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM conversations", [], |row| row.get(0))
            .map_err(|e| e.to_string())?;
        Ok(count)
    }

    // ── Profile methods ─────────────────────────────────────────────

    /// Add a batch of extracted facts about the user.
    pub fn add_profile_facts(&self, facts: Vec<String>) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("INSERT OR IGNORE INTO user_profile (fact) VALUES (?)")
            .map_err(|e| e.to_string())?;
        
        for fact in facts {
            let fact_trim = fact.trim();
            if !fact_trim.is_empty() {
                stmt.execute(params![fact_trim]).map_err(|e| e.to_string())?;
            }
        }
        Ok(())
    }

    /// Retrieve all known facts about the user.
    pub fn get_profile_facts(&self) -> Result<Vec<String>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT fact FROM user_profile ORDER BY id ASC")
            .map_err(|e| e.to_string())?;
        
        let rows = stmt
            .query_map([], |row| row.get::<_, String>(0))
            .map_err(|e| e.to_string())?;
            
        let mut facts = Vec::new();
        for r in rows {
            if let Ok(f) = r {
                facts.push(f);
            }
        }
        Ok(facts)
    }

    // ── Indexed Directories ─────────────────────────────────────────

    pub fn add_indexed_directory(&self, path: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute(
            "INSERT INTO indexed_directories (path, last_indexed_at) VALUES (?1, datetime('now'))
             ON CONFLICT(path) DO UPDATE SET last_indexed_at = datetime('now')",
            params![path],
        )
        .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn remove_indexed_directory(&self, path: &str) -> Result<(), String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        conn.execute("DELETE FROM indexed_directories WHERE path = ?", params![path])
            .map_err(|e| e.to_string())?;
        Ok(())
    }

    pub fn list_indexed_directories(&self) -> Result<Vec<IndexedDirectory>, String> {
        let conn = self.conn.lock().map_err(|e| e.to_string())?;
        let mut stmt = conn
            .prepare("SELECT path, last_indexed_at FROM indexed_directories ORDER BY last_indexed_at DESC")
            .map_err(|e| e.to_string())?;
        
        let rows = stmt
            .query_map([], |row| {
                Ok(IndexedDirectory {
                    path: row.get(0)?,
                    last_indexed_at: row.get(1)?,
                })
            })
            .map_err(|e| e.to_string())?;

        let mut dirs = Vec::new();
        for r in rows {
            if let Ok(d) = r {
                dirs.push(d);
            }
        }
        Ok(dirs)
    }
}

// ── Tauri Commands ───────────────────────────────────────────────────

#[tauri::command]
pub fn list_indexed_directories(
    db: tauri::State<'_, Database>,
) -> Result<Vec<IndexedDirectory>, String> {
    db.list_indexed_directories()
}

#[tauri::command]
pub fn remove_indexed_directory(
    db: tauri::State<'_, Database>,
    path: String,
) -> Result<(), String> {
    db.remove_indexed_directory(&path)
}

/// Summary for conversation list views (includes message count for size label).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConversationSummary {
    pub id: String,
    pub title: String,
    pub core_memory: String,
    pub created_at: String,
    pub updated_at: String,
    pub message_count: i64,
}

/// A single message record from the database.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MessageRecord {
    pub id: String,
    pub conversation_id: String,
    pub role: String,
    pub content: String,
    pub timestamp: String,
    pub created_at: String,
}

/// Initialize the database as a Tauri managed state.
pub fn init_database(app: &tauri::App) -> Result<Database, String> {
    let app_data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;

    let db_path = app_data_dir.join("ledger.db");
    let db = Database::new(&db_path)?;
    db.migrate()?;
    Ok(db)
}
