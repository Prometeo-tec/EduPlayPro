const fs = require('fs');
const content = fs.readFileSync('c:\\aaVic\\Github\\AntiGravity\\edu-play\\src\\App.jsx', 'utf8');

let braceStack = [];
let lines = content.split('\n');

const components = [19, 236, 297, 384, 432, 527];

for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    for (let j = 0; j < line.length; j++) {
        let char = line[j];
        if (char === '{') braceStack.push({ line: i + 1, col: j + 1 });
        if (char === '}') {
            if (braceStack.length === 0) {
                console.log(`Extra } at line ${i + 1}`);
            } else {
                let opener = braceStack.pop();
                if (components.includes(opener.line)) {
                    console.log(`The { from line ${opener.line} is closed at line ${i + 1}`);
                }
            }
        }
    }
}
