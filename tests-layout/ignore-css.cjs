// The static renderer runs under plain tsx, which cannot load a stylesheet imported by a component (Next.js does that). The page gets its CSS inlined instead.
require.extensions['.css'] = () => {};
