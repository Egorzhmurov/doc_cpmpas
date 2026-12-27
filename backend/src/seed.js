import { db } from "./db.js";

const seeds = [
  {
    title: "Backend Fundamentals", category: "Backend", difficulty: "beginner",
    description: "Build a foundation in web servers, databases and APIs.",
    steps: [
      ["Learn HTTP and REST", "Understand requests, responses, methods and status codes.", "https://developer.mozilla.org/en-US/docs/Web/HTTP", 120],
      ["Build an Express API", "Create routes, middleware and error handling.", "https://expressjs.com/en/starter/hello-world.html", 180],
      ["Model data with SQL", "Practice tables, relationships and parameterized queries.", "https://www.sqlite.org/lang.html", 180],
    ],
  },
  {
    title: "React Mastery", category: "Frontend", difficulty: "intermediate",
    description: "Develop maintainable interactive interfaces with React.",
    steps: [
      ["Build components", "Compose a user interface from reusable components.", "https://react.dev/learn", 120],
      ["Manage state", "Use state and share it between components.", "https://react.dev/learn/managing-state", 180],
      ["Synchronize with effects", "Connect components to external systems safely.", "https://react.dev/learn/synchronizing-with-effects", 120],
    ],
  },
  {
    title: "Cybersecurity Basics", category: "Security", difficulty: "beginner",
    description: "Learn foundational practices for securing applications.",
    steps: [
      ["Study web security risks", "Explore common application security risks and defenses.", "https://owasp.org/www-project-top-ten/", 120],
      ["Secure authentication", "Learn password storage and authentication fundamentals.", "https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html", 120],
      ["Protect application data", "Apply access controls and protect sensitive data.", "https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html", 120],
    ],
  },
];

db.transaction(() => {
  const username = "__doc_compass_seed__";
  const email = "__doc_compass_seed__@invalid.example";
  let user = db.prepare("SELECT * FROM users WHERE username = ? OR email = ?").get(username, email);
  if (user && (user.username !== username || user.email !== email || user.password_hash !== "!")) {
    throw new Error("Seed account identity conflicts with an existing user");
  }
  if (!user) {
    const id = db.prepare("INSERT INTO users (username,email,password_hash) VALUES (?,?,?)").run(username, email, "!").lastInsertRowid;
    user = { id };
  }
  const find = db.prepare("SELECT id FROM roadmaps WHERE user_id = ? AND title = ?");
  const addRoadmap = db.prepare("INSERT INTO roadmaps (user_id,title,description,category,difficulty,is_public) VALUES (?,?,?,?,?,1)");
  const addStep = db.prepare("INSERT INTO steps (roadmap_id,title,description,resource_url,estimated_minutes,position) VALUES (?,?,?,?,?,?)");
  for (const seed of seeds) {
    if (find.get(user.id, seed.title)) continue;
    const id = addRoadmap.run(user.id, seed.title, seed.description, seed.category, seed.difficulty).lastInsertRowid;
    seed.steps.forEach((step, position) => addStep.run(id, ...step, position));
  }
})();
db.close();
console.log("Public roadmaps seeded.");
