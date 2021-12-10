const fs = require("fs");
const techAllFile = fs.readFileSync('TECH.ALL')
const c = console.log.bind(console);

c(techAllFile.toString('win-1251'))
