use serde::{Deserialize, Serialize};
use std::path::PathBuf;

/// A 2D grid of cell values (rows × columns).
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpreadsheetData {
    pub headers: Vec<String>,
    pub rows: Vec<Vec<String>>,
    pub total_rows: usize,
    pub total_cols: usize,
    pub file_name: String,
}

/// File info for directory listings.
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FileInfo {
    pub name: String,
    pub path: String,
    pub extension: String,
    pub size_bytes: u64,
    pub is_directory: bool,
}

/// Read a CSV file and return structured data.
#[tauri::command]
pub async fn read_csv(path: String) -> Result<SpreadsheetData, String> {
    let file_path = PathBuf::from(&path);
    let file_name = file_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "unknown.csv".to_string());

    let mut reader = csv::ReaderBuilder::new()
        .has_headers(true)
        .flexible(true)
        .from_path(&file_path)
        .map_err(|e| format!("Failed to open CSV: {}", e))?;

    let headers: Vec<String> = reader
        .headers()
        .map_err(|e| format!("Failed to read headers: {}", e))?
        .iter()
        .map(|h| h.to_string())
        .collect();

    let mut rows = Vec::new();
    for result in reader.records() {
        let record = result.map_err(|e| format!("Failed to read row: {}", e))?;
        let row: Vec<String> = record.iter().map(|cell| cell.to_string()).collect();
        rows.push(row);
    }

    let total_rows = rows.len();
    let total_cols = headers.len();

    Ok(SpreadsheetData {
        headers,
        rows,
        total_rows,
        total_cols,
        file_name,
    })
}

/// Write data to a CSV file.
#[tauri::command]
pub async fn write_csv(path: String, data: SpreadsheetData) -> Result<(), String> {
    let mut writer = csv::WriterBuilder::new()
        .from_path(&path)
        .map_err(|e| format!("Failed to create CSV: {}", e))?;

    // Write headers
    writer
        .write_record(&data.headers)
        .map_err(|e| format!("Failed to write headers: {}", e))?;

    // Write rows
    for row in &data.rows {
        writer
            .write_record(row)
            .map_err(|e| format!("Failed to write row: {}", e))?;
    }

    writer
        .flush()
        .map_err(|e| format!("Failed to flush CSV: {}", e))?;

    Ok(())
}

/// Read an XLSX file and return structured data.
#[tauri::command]
pub async fn read_xlsx(path: String) -> Result<SpreadsheetData, String> {
    use calamine::{open_workbook, Reader, Xlsx};

    let file_path = PathBuf::from(&path);
    let file_name = file_path
        .file_name()
        .map(|n| n.to_string_lossy().to_string())
        .unwrap_or_else(|| "unknown.xlsx".to_string());

    let mut workbook: Xlsx<_> =
        open_workbook(&file_path).map_err(|e| format!("Failed to open XLSX: {}", e))?;

    // Get the first sheet
    let sheet_names = workbook.sheet_names().to_vec();
    let sheet_name = sheet_names
        .first()
        .ok_or_else(|| "No sheets found in workbook".to_string())?
        .clone();

    let range = workbook
        .worksheet_range(&sheet_name)
        .map_err(|e| format!("Failed to read sheet: {}", e))?;

    let mut all_rows: Vec<Vec<String>> = Vec::new();
    for row in range.rows() {
        let cells: Vec<String> = row
            .iter()
            .map(|cell| {
                use calamine::Data;
                match cell {
                    Data::Empty => String::new(),
                    Data::String(s) => s.clone(),
                    Data::Float(f) => {
                        if f.fract() == 0.0 {
                            format!("{}", *f as i64)
                        } else {
                            format!("{}", f)
                        }
                    }
                    Data::Int(i) => format!("{}", i),
                    Data::Bool(b) => format!("{}", b),
                    Data::Error(e) => format!("#ERR: {:?}", e),
                    Data::DateTime(dt) => format!("{}", dt),
                    Data::DateTimeIso(s) => s.clone(),
                    Data::DurationIso(s) => s.clone(),
                }
            })
            .collect();
        all_rows.push(cells);
    }

    // First row is headers
    let (headers, rows) = if all_rows.is_empty() {
        (Vec::new(), Vec::new())
    } else {
        let headers = all_rows.remove(0);
        (headers, all_rows)
    };

    let total_rows = rows.len();
    let total_cols = headers.len();

    Ok(SpreadsheetData {
        headers,
        rows,
        total_rows,
        total_cols,
        file_name,
    })
}

/// Write data to an XLSX file.
#[tauri::command]
pub async fn write_xlsx(path: String, data: SpreadsheetData) -> Result<(), String> {
    use rust_xlsxwriter::*;

    let mut workbook = Workbook::new();
    let sheet = workbook.add_worksheet();

    // Header format
    let header_format = Format::new().set_bold();

    // Write headers
    for (col, header) in data.headers.iter().enumerate() {
        sheet
            .write_string_with_format(0, col as u16, header, &header_format)
            .map_err(|e| format!("Failed to write header: {}", e))?;
    }

    // Write data rows
    for (row_idx, row) in data.rows.iter().enumerate() {
        for (col_idx, cell) in row.iter().enumerate() {
            // Try to parse as number first
            if let Ok(num) = cell.parse::<f64>() {
                sheet
                    .write_number((row_idx + 1) as u32, col_idx as u16, num)
                    .map_err(|e| format!("Failed to write cell: {}", e))?;
            } else {
                sheet
                    .write_string((row_idx + 1) as u32, col_idx as u16, cell)
                    .map_err(|e| format!("Failed to write cell: {}", e))?;
            }
        }
    }

    workbook
        .save(&path)
        .map_err(|e| format!("Failed to save XLSX: {}", e))?;

    Ok(())
}

/// List files in a directory, optionally filtered by extension.
#[tauri::command]
pub async fn list_files(
    dir: String,
    extensions: Option<Vec<String>>,
) -> Result<Vec<FileInfo>, String> {
    let dir_path = PathBuf::from(&dir);
    if !dir_path.is_dir() {
        return Err(format!("Not a directory: {}", dir));
    }

    let entries =
        std::fs::read_dir(&dir_path).map_err(|e| format!("Failed to read directory: {}", e))?;

    let mut files = Vec::new();
    for entry in entries {
        let entry = entry.map_err(|e| format!("Failed to read entry: {}", e))?;
        let path = entry.path();
        let metadata = entry
            .metadata()
            .map_err(|e| format!("Failed to read metadata: {}", e))?;

        let extension = path
            .extension()
            .map(|e| e.to_string_lossy().to_lowercase())
            .unwrap_or_default();

        // Filter by extension if specified
        if let Some(ref exts) = extensions {
            if !metadata.is_dir() && !exts.iter().any(|e| e.to_lowercase() == extension) {
                continue;
            }
        }

        files.push(FileInfo {
            name: path
                .file_name()
                .map(|n| n.to_string_lossy().to_string())
                .unwrap_or_default(),
            path: path.to_string_lossy().to_string(),
            extension,
            size_bytes: metadata.len(),
            is_directory: metadata.is_dir(),
        });
    }

    // Sort: directories first, then by name
    files.sort_by(|a, b| {
        b.is_directory
            .cmp(&a.is_directory)
            .then(a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    Ok(files)
}
