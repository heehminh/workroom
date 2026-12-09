# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

"내 작업실" (Workroom) is a personal, single-user web app that runs locally on Windows. It has four tabs: 표 편집 (CSV/Excel), 문서 (a rich-text editor with Word/한글 import and export), 파일 보관함 (a vault for any file, with PDF sticky notes) and 휴지통 (trash). The backend is FastAPI + SQLite. The frontend is React 19 + Vite + TypeScript, and its built `frontend/dist` is served by the backend. `README.md` is the detailed reference (Korean), covering every feature, the full API table and the maintenance notes. The user communicates in Korean.

## Commands

The environment is Windows. In Git Bash, Node is not on PATH: run `export PATH="/c/Program Files/nodejs:$PATH"` first.

A security proxy re-signs TLS on this machine. npm needs `NODE_USE_SYSTEM_CA=1` (or `NODE_OPTIONS=--use-system-ca`). Do not turn off strict-ssl.

```bat
setup.cmd                 :: first time: venv, npm install, build
start.cmd                 :: serve dist on http://127.0.0.1:8765
dev.cmd                   :: uvicorn --reload (8765) + Vite (5173, proxies /api)
stop.cmd / autostart-install.cmd   :: stop / (re)start the background server (pythonw backend\run_server.py)
```

The user's real data is served on port 8765 by the autostart server. Its log is `backend/data/server.log`.
- After a frontend change, `npm run build` is enough; a browser refresh picks it up.
- After a backend change, restart the server: `.\stop.cmd; .\autostart-install.cmd` from PowerShell.

Backend (run from `backend/`):
```bash
.venv/Scripts/python -m pytest -q                                   # all tests
.venv/Scripts/python -m pytest -q tests/test_docs.py -k memo        # single file / test
```

Frontend (run from `frontend/`):
```bash
npm run build        # tsc -b + vite build (the type check)
npm run lint         # oxlint
npm test             # vitest run (src/**/*.test.ts)
npx vitest run src/lib/view.test.ts   # single test file
```

## Architecture

**Backend layering:**
- `app/routers/*` holds thin HTTP handlers.
- All SQL lives in the `*_repo.py` modules:
  - `repo.py`: tables and versions
  - `docs_repo.py`: documents, document versions and folders
  - `vault_repo.py`: vault items, versions, tags and PDF notes
- Format conversion is in `csv_io`, `xlsx_io`, `docx_io`, `hwpx_io` and `pdf_notes`.
- `schemas.py` holds the Pydantic models. They must stay in sync with `frontend/src/types.ts`.
- `create_app(db_path, frontend_dist, files_dir, backup_dir)` in `main.py` builds the app. Everything is injectable for tests.

**Data model.** Each 표 or 문서 has a live **draft row** that autosave overwrites (`files` / `docs`), plus immutable **version snapshots** (`versions` / `doc_versions`).
- A version has a `kind`, and version numbers are never reused.
- Table cells, `headers`, `rows` and `marks` (cell highlight colours, same shape as `rows`) are stored as JSON strings.
- Document bodies are the editor's HTML. Images are embedded as base64.

**Schema changes.** Append a SQL string to `MIGRATIONS` in `app/db.py`. Never edit existing entries; they are applied by index via `PRAGMA user_version`.

**Soft delete.** Trash sets `deleted_at` on `files`, `docs` and `vault_items`. Every list or get query must filter `deleted_at IS NULL`. Expired items are purged on the backup loop's hourly tick.

**Vault blobs (`blobs.py`).** Files are stored under `data/files/<sha[:2]>/<sha256>`, de-duplicated by content.
- A blob is deleted only when no version still references it. `vault_repo.delete_*` returns the hashes that are safe to remove.
- PDF notes are stored in PDF coordinates per version. The 메모 포함 PDF download adds them to a copy of the PDF as pypdf annotations.

**Backup.**
- `backup.py`: a timer zips a SQLite-API snapshot of the DB and copies new blobs to the backup folder (default `OneDrive\내 작업실 백업`).
- `backup_export.py`: writes the user-selected items with readable names into `선택 백업/백업-*.zip`.
- Tests must pass `backup_dir=None` or a tmp folder so they never write to OneDrive. The `client` fixture in `tests/conftest.py` already does this.

**Document editor.** TipTap, in `frontend/src/components/DocEditor.tsx`.
- Custom marks and extensions live there and in `lib/memoMark.ts`. 메모 comments are `<span data-memo-id data-memo>` inside the HTML.
- When you add a new node or mark, also handle its tag in `_Writer.block` / `_Writer.inline` in **both** `docx_io.py` and `hwpx_io.py`. Otherwise Word/한글 export silently keeps only the text.
- `docx_io._new_document` and `hwpx_io._ensure_skeleton` work around a local cleanup tool that deletes the template files shipped inside the packages.

**Frontend.**
- `App.tsx` does hash routing (`#/`, `#/docs`, `#/vault`, `#/trash`). The pages are in `src/pages`.
- Table editing is a reducer in `hooks/useTable.ts`: add new actions to `TableAction`. `useAutosave` debounces draft saves.
- Per-browser UI state (panel open/closed, last doc, scroll positions, column widths) goes in `localStorage` under `workroom:*` keys. Use the `hooks/useStoredFlag.ts` hook for boolean flags such as panel open/closed.
- Colours are `light-dark()` tokens in `:root` of `src/index.css`.
- Highlight colours must match across three places: `backend/app/table.py` `MARK_COLORS`, `frontend/src/lib/marks.ts`, and the `index.css` `--mark-*` variables.
- pdf.js assets (cmaps, fonts, wasm) are copied to `/pdfjs/` by the plugin in `vite.config.ts`.

## Working conventions

- Make one commit per feature and update `README.md`: the feature section, plus the API table when endpoints change. Push only when asked.
- Ignore the sibling project `check-opendata` (port 8080); it is out of scope.
- No browser E2E suite is committed. Features have been verified with ad-hoc Playwright scripts (driving msedge) against a throwaway server, for example:

  ```bash
  WORKROOM_DB=<tmp>/test.db WORKROOM_BACKUP_DIR=<tmp>/backup uvicorn app.main:app --port 8790
  ```

  Never point tests at port 8765, which holds real data.
