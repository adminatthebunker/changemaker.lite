const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const models = Object.keys(prisma).filter(k => !k.startsWith("_") && !k.startsWith("$"));
console.log("Total models:", models.length);
console.log("Has video:", models.includes("video"));
console.log("Has job:", models.includes("job"));
console.log("Has publicMedia:", models.includes("publicMedia"));
console.log("First 10:", models.slice(0, 10));
console.log("Last 10:", models.slice(-10));
