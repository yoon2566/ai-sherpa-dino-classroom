// Regression entry point for the current single-choice/custom-input contract.
// The former handwritten DOM fixture duplicated obsolete selection semantics.
const {execFileSync}=require('node:child_process'),path=require('node:path');
for(const test of ['verify-fix1-selection.cjs','verify-fix1-lifecycle.cjs','verify-fix1-runtime.cjs'])execFileSync(process.execPath,[path.join(__dirname,test)],{stdio:'inherit',cwd:path.resolve(__dirname,'..')});
