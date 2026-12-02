import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: ['dist/**/*', 'node_modules/**/*', '.data/**/*', 'src/**/*', 'server.ts'],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
