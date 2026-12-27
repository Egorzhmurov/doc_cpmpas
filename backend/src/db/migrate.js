export function migrateLegacyDatabase(db, schema) {
  const expected = {
    roadmaps: {
      columns: ["id", "user_id", "title", "description", "category", "difficulty", "is_public", "created_at", "updated_at"],
      defaults: { description: "''", category: "'General'" },
    },
    steps: {
      columns: ["id", "roadmap_id", "title", "description", "resource_url", "estimated_minutes", "status", "notes", "position", "created_at", "updated_at"],
      defaults: { description: "''", resource_url: "''", estimated_minutes: "30", notes: "''" },
    },
  };
  const metadata = Object.fromEntries(Object.keys(expected).map((table) => [table, db.pragma(`table_info(${table})`)]));
  const needsMigration = Object.entries(expected).some(([table, { defaults }]) =>
    Object.entries(defaults).some(([name, value]) => {
      const column = metadata[table].find((item) => item.name === name);
      return !column || column.notnull !== 1 || column.dflt_value !== value;
    }));
  if (needsMigration) {
    for (const [table, { columns }] of Object.entries(expected)) {
      const existing = metadata[table].map((column) => column.name);
      if (existing.length !== columns.length || columns.some((column) => !existing.includes(column))) {
        throw new Error(`Cannot migrate ${table}: unexpected columns; back up and migrate the database manually`);
      }
    }
    const objects = db.prepare("SELECT sql FROM sqlite_master WHERE tbl_name IN ('roadmaps', 'steps') AND type IN ('index', 'trigger') AND sql IS NOT NULL").all();
    const createReplacement = (table) => {
      const match = schema.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${table} \\([\\s\\S]*?\\n\\);`));
      if (!match) throw new Error(`Missing ${table} schema`);
      return match[0].replace(`IF NOT EXISTS ${table}`, `${table}_new`);
    };
    db.pragma("foreign_keys = OFF");
    db.pragma("legacy_alter_table = ON");
    try {
      db.transaction(() => {
        db.exec(createReplacement("roadmaps"));
        db.exec(createReplacement("steps"));
        db.exec(`
        INSERT INTO roadmaps_new SELECT id,user_id,title,COALESCE(description,''),COALESCE(category,'General'),
          difficulty,is_public,created_at,updated_at FROM roadmaps;
        INSERT INTO steps_new SELECT id,roadmap_id,title,COALESCE(description,''),COALESCE(resource_url,''),
          COALESCE(estimated_minutes,30),status,COALESCE(notes,''),position,created_at,updated_at FROM steps;
        DROP TABLE steps;
        DROP TABLE roadmaps;
        ALTER TABLE roadmaps_new RENAME TO roadmaps;
        ALTER TABLE steps_new RENAME TO steps;
      `);
        for (const object of objects) db.exec(object.sql);
        if (db.pragma("foreign_key_check").length) throw new Error("Cannot migrate database with foreign key violations");
      })();
    } finally {
      db.pragma("legacy_alter_table = OFF");
      db.pragma("foreign_keys = ON");
    }
  }
}
