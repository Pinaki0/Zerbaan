const fs = require("fs");
const path = require("path");
const { connectDB, getDB } = require("./db");

const FILES = {
  "orders.json": path.join(__dirname, "orders.json"),
  "users.json": path.join(__dirname, "users.json"),
  "sessions.json": path.join(__dirname, "sessions.json"),
  "store.json": path.join(__dirname, "data", "store.json"),
};

const origWriteFileSync = fs.writeFileSync.bind(fs);

function matchKey(filePath) {
  const base = path.basename(String(filePath));
  return FILES[base] ? base : null;
}

fs.writeFileSync = function (filePath, data, options) {
  const result = origWriteFileSync(filePath, data, options);
  const key = matchKey(filePath);
  if (key) {
    try {
      const db = getDB();
      const content = typeof data === "string" ? data : data.toString("utf8");
      db.collection("app_state")
        .updateOne(
          { _id: key },
          { $set: { content, updatedAt: new Date() } },
          { upsert: true }
        )
        .catch((err) => console.error("Mongo sync error:", key, err.message));
    } catch (_) {}
  }
  return result;
};

async function initMongoSync() {
  const db = await connectDB();
  const col = db.collection("app_state");
  fs.mkdirSync(path.join(__dirname, "data"), { recursive: true });

  for (const [key, fullPath] of Object.entries(FILES)) {
    const doc = await col.findOne({ _id: key });
    if (doc && typeof doc.content === "string") {
      origWriteFileSync(fullPath, doc.content, "utf8");
      console.log("Loaded from MongoDB:", key);
    } else if (fs.existsSync(fullPath)) {
      const content = fs.readFileSync(fullPath, "utf8");
      await col.updateOne(
        { _id: key },
        { $set: { content, updatedAt: new Date() } },
        { upsert: true }
      );
      console.log("Seeded to MongoDB:", key);
    }
  }
}

module.exports = { initMongoSync };
