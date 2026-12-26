const fs = require("fs");
const path = require("path");
const { connectDB, getDB } = require("./db");

const FILES = {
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

    if (key === "store.json") {
      const ordersPath = path.join(__dirname, "orders.json");
      if (fs.existsSync(ordersPath)) {
        try {
          const orders = JSON.parse(fs.readFileSync(ordersPath, "utf8"));
          if (Array.isArray(orders) && orders.length > 0) {
            const storeData = JSON.parse(fs.readFileSync(fullPath, "utf8"));
            if (!Array.isArray(storeData.orders)) storeData.orders = [];
            if (!Array.isArray(storeData.buyers)) storeData.buyers = [];

            let changed = false;
            const existingOrderIds = new Set(storeData.orders.map(o => o.orderId));

            for (const order of orders) {
              if (order && order.orderId && !existingOrderIds.has(order.orderId)) {
                storeData.orders.push(order);
                existingOrderIds.add(order.orderId);
                changed = true;

                const cust = order.customer;
                if (cust) {
                  const existingBuyer = storeData.buyers.find(b =>
                    (cust.phone && String(b.phone) === String(cust.phone)) ||
                    (cust.email && String(b.email) === String(cust.email))
                  );
                  const buyerEntry = {
                    name: cust.name || '',
                    phone: cust.phone || '',
                    email: cust.email || '',
                    address: cust.address || '',
                    lastOrderAt: order.createdAt || new Date().toISOString()
                  };
                  if (existingBuyer) {
                    if (!existingBuyer.email && buyerEntry.email) { existingBuyer.email = buyerEntry.email; changed = true; }
                    if (!existingBuyer.address && buyerEntry.address) { existingBuyer.address = buyerEntry.address; changed = true; }
                    if (!existingBuyer.phone && buyerEntry.phone) { existingBuyer.phone = buyerEntry.phone; changed = true; }
                    if (!existingBuyer.name && buyerEntry.name) { existingBuyer.name = buyerEntry.name; changed = true; }
                  } else {
                    storeData.buyers.push({
                      id: 'BUYER-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
                      ...buyerEntry,
                      createdAt: order.createdAt || new Date().toISOString()
                    });
                    changed = true;
                  }
                }
              }
            }

            if (changed) {
              fs.writeFileSync(fullPath, JSON.stringify(storeData, null, 2), "utf8");
              console.log("Merged orders.json into store.json and uploaded to MongoDB.");
            }
          }
        } catch (err) {
          console.error("Error merging orders.json:", err.message);
        }
      }
    }
  }
}

module.exports = { initMongoSync };
