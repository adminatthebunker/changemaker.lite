const { PrismaClient } = require("@prisma/client");
const prisma = new PrismaClient();
const models = Object.keys(prisma).filter(k => !k.startsWith("_") && !k.startsWith("$"));
console.log("Total models:", models.length);
console.log("Models:", models);
console.log("Has video:", models.includes("video"));
