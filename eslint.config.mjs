export default [
  {ignores:['.agents/**','dist/**','node_modules/**','**/__pycache__/**','graphify-out/**','src/components/ui/**/*.tsx']},
  {
    files:['**/*.js','**/*.mjs','**/*.jsx'],
    languageOptions:{ecmaVersion:'latest',sourceType:'module',parserOptions:{ecmaFeatures:{jsx:true}}},
    // This legacy JS/JSX application has DOM globals and intentionally compact
    // generated shaders. Check syntax/duplicate declarations and basic correctness
    // without enabling style churn or pretending this is a full type-check.
    rules:{'no-dupe-keys':'error','no-unreachable':'error'}
  }
]
