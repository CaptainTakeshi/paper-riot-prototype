import { defineConfig } from 'vite';

// Relative URLs throughout: the build has to run from github.io/<repo>/ and from
// a plain folder, neither of which is the domain root.
export default defineConfig({
  base: './',
});
