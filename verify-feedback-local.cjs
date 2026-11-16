// Current classroom regression entry. The obsolete Node-service/handmade-DOM fixture
// is replaced by checks against the deployed classroom implementation.
const {execFileSync}=require('node:child_process'),path=require('node:path');
for(const test of ["verify-classroom-tablet.mjs","verify-fix1-selection.cjs"])execFileSync(process.execPath,[path.join(__dirname,test)],{stdio:'inherit',cwd:path.resolve(__dirname,'..')});
