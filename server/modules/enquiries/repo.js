// The enquiry table's SQL, the only place it is written (docs/architecture/03-backend.md, "Layers inside a module").

export function insertEnquiry(db, e) {
  db.prepare(`INSERT INTO enquiry (id, name, email, for_whom, level, timezone, message, created_at)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
    .run(e.id, e.name, e.email, e.forWhom ?? null, e.level ?? null, e.timezone ?? null, e.message, e.createdAt);
}
