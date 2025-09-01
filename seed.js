// backend/scripts/seed.js  (ESM; paste over your existing seed.js)
import "dotenv/config.js";
import mongoose from "mongoose";
import "../config/db.js"; // ensures mongoose connects

import User from "../models/User.js";
import Conversation from "../models/Conversation.js";
import Message from "../models/Message.js";

// ————— helpers —————
const dice = (name) =>
  `https://api.dicebear.com/7.x/adventurer/svg?seed=${encodeURIComponent(
    name
  )}`;

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

const dmSamples = [
  ["Hey, ready for the sprint review?", "Yep! Polishing my demo now."],
  ["Morning! Did you see the bug ticket?", "I’ll grab it after standup."],
  ["Got a minute to sync?", "Sure, ping me in 5."],
  ["Mockups look great 👏", "Thanks! PR is up."],
  ["Lunch today?", "Let’s do 12:30."],
  ["Shipping hotfix in 10.", "Roger that."],
];

const groupLines = [
  "New build is live 🚀",
  "Please review the doc I shared.",
  "Great job on the release, team! 🎉",
  "Meeting at 3pm — bring questions.",
  "Heads up: deploying now.",
  "CI is green, merging.",
  "Nice catch on that edge case.",
  "We’ll iterate on the UX next sprint.",
];

async function addMessage(conversationId, senderId, text, readBy = []) {
  const msg = await Message.create({
    conversationId,
    senderId,
    text,
    readBy,
  });
  await Conversation.findByIdAndUpdate(conversationId, {
    lastMessage: msg._id,
    updatedAt: msg.createdAt,
  });
  return msg;
}

async function ensureDM(aId, bId) {
  const convo =
    (await Conversation.findOne({
      isGroup: false,
      members: { $all: [aId, bId], $size: 2 },
    })) || (await Conversation.create({ isGroup: false, members: [aId, bId] }));
  return convo;
}

// ————— main —————
async function run() {
  console.log("Seeding …");

  // reset
  await Promise.all([
    User.deleteMany({}),
    Conversation.deleteMany({}),
    Message.deleteMany({}),
  ]);

  // users (20 total; Bob is our main user)
  const NAMES = [
    "Bob Nguyen",
    "Diana Patel",
    "Charlie Kim",
    "Alice Lee",
    "Frank Garcia",
    "Harry Fettel",
    "Maria Gonzalez",
    "Jenny Li",
    "Ted Brother",
    "Marcus Reed",
    "Ivy Chen",
    "Noah Singh",
    "Olivia Park",
    "Victor Ramos",
    "Sophia Brown",
    "Liam Carter",
    "Ava Turner",
    "Ethan Brooks",
    "Nina Alvarez",
    "Owen Walker",
  ];

  const users = await Promise.all(
    NAMES.map((name) =>
      User.create({
        name,
        email: `${name.split(" ")[0].toLowerCase()}@example.com`,
        password: "123456", // model hook should hash
        avatarUrl: dice(name),
      })
    )
  );

  const byName = Object.fromEntries(users.map((u) => [u.name, u]));
  const bob = byName["Bob Nguyen"];

  // ——— Bob’s DMs with everyone else
  const others = users.filter((u) => String(u._id) !== String(bob._id));
  for (let i = 0; i < others.length; i++) {
    const other = others[i];
    const convo = await ensureDM(bob._id, other._id);

    const pair = dmSamples[i % dmSamples.length];
    await addMessage(convo._id, other._id, pair[0], [bob._id]);
    await addMessage(convo._id, bob._id, pair[1], [other._id]);
    await addMessage(convo._id, other._id, "cool");
    await addMessage(convo._id, bob._id, "👍");
  }

  // ——— Extra DMs between non-Bob users (to push total conversations > 50)
  // pick ~20 random unique pairs
  const extraPairs = new Set();
  while (extraPairs.size < 20) {
    const a = pick(others);
    const b = pick(others.filter((u) => String(u._id) !== String(a._id)));
    const key =
      String(a._id) < String(b._id) ? `${a._id}_${b._id}` : `${b._id}_${a._id}`;
    extraPairs.add(key);
  }

  for (const key of extraPairs) {
    const [aId, bId] = key.split("_");
    const convo = await ensureDM(aId, bId);
    const pair = pick(dmSamples);
    await addMessage(convo._id, aId, pair[0], [bId]);
    await addMessage(convo._id, bId, pair[1], [aId]);
    if (Math.random() > 0.5) await addMessage(convo._id, aId, "kk");
  }

  // ——— Groups (about 12, Bob in half of them)
  const GROUP_DEFS = [
    { name: "Office chat", size: 6, mustIncludeBob: true },
    { name: "Frontend squad", size: 5, mustIncludeBob: true },
    { name: "Design crew", size: 5, mustIncludeBob: true },
    { name: "QA Lab", size: 6, mustIncludeBob: false },
    { name: "DevOps", size: 5, mustIncludeBob: false },
    { name: "Product Council", size: 6, mustIncludeBob: true },
    { name: "Marketing", size: 5, mustIncludeBob: false },
    { name: "Random", size: 7, mustIncludeBob: true },
    { name: "Weekend Plans", size: 4, mustIncludeBob: false },
    { name: "Book Club", size: 5, mustIncludeBob: true },
    { name: "Music Jam", size: 4, mustIncludeBob: false },
    { name: "Release War Room", size: 6, mustIncludeBob: true },
  ];

  for (const g of GROUP_DEFS) {
    const pool = [...others];
    const members = new Set();
    if (g.mustIncludeBob) members.add(String(bob._id));
    while (members.size < g.size) members.add(String(pick(pool)._id));

    const ids = [...members];
    const convo = await Conversation.create({
      isGroup: true,
      name: g.name,
      members: ids,
    });

    // 6–10 messages per group
    const count = 6 + Math.floor(Math.random() * 5);
    for (let i = 0; i < count; i++) {
      const who = pick(ids);
      await addMessage(convo._id, who, pick(groupLines));
    }
  }

  const convCount = await Conversation.countDocuments();
  const msgCount = await Message.countDocuments();
  console.log(
    `✅ Seeded ${users.length} users, ${convCount} conversations, ${msgCount} messages.`
  );

  await mongoose.connection.close();
  process.exit(0);
}

run().catch((e) => {
  console.error(e);
  mongoose.connection.close().finally(() => process.exit(1));
});
