use std::fs;
use std::sync::Arc;
use tauri::{AppHandle, Emitter, State};
use ignore::WalkBuilder;

use crate::database::Database;
use crate::memory::{MemoryRecord, VectorStore};
use crate::ollama::{generate_embedding, OllamaClient};

#[tauri::command]
pub async fn index_local_directory(
    path: String,
    db: State<'_, Database>,
    store: State<'_, Arc<VectorStore>>,
    ollama: State<'_, Arc<OllamaClient>>,
    app: AppHandle,
) -> Result<usize, String> {
    // 1. Mark directory as indexed in DB
    db.add_indexed_directory(&path)?;

    // 2. Set up walker
    let walker = WalkBuilder::new(&path)
        .hidden(true)
        .git_ignore(true)
        .build();

    let valid_exts = [
        "txt", "md", "rs", "ts", "tsx", "js", "jsx", "html", "css", "json", "toml", "yml", "yaml",
        "py", "go", "c", "cpp", "h",
    ];

    let mut count = 0;

    // Emit start event
    let _ = app.emit("indexer-progress", format!("Started indexing: {}", path));

    for result in walker {
        if let Ok(entry) = result {
            if entry.file_type().map_or(false, |ft| ft.is_file()) {
                let file_path = entry.path();
                let ext = file_path.extension().and_then(|s| s.to_str()).unwrap_or("");

                if valid_exts.contains(&ext) {
                    if let Ok(content) = fs::read_to_string(file_path) {
                        let source_id = file_path.to_string_lossy().to_string();

                        // Emit progress
                        let _ = app.emit("indexer-progress", format!("Embedding: {}", source_id));

                        // Generate embedding
                        let prefixed = format!("search_document: {}", content);
                        
                        // Handle too large documents by truncating to ~8000 chars for MVP 
                        // (Ideally we would chunk it, but for Phase 4 MVP, truncation works)
                        let truncated = prefixed.chars().take(8000).collect::<String>();

                        if let Ok(embedding) = generate_embedding(&ollama, &truncated).await {
                            let record = MemoryRecord {
                                id: source_id,
                                source_type: "local_file".to_string(),
                                content: content.chars().take(8000).collect::<String>(),
                                embedding,
                                created_at: chrono::Utc::now()
                                    .format("%Y-%m-%d %H:%M:%S")
                                    .to_string(),
                            };

                            if store.upsert(vec![record]).await.is_ok() {
                                count += 1;
                            }
                        }
                    }
                }
            }
        }
    }

    let _ = app.emit(
        "indexer-progress",
        format!("Indexing complete. {} files embedded.", count),
    );

    Ok(count)
}
