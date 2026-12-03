// Method and path patterns with :params (docs/architecture/03-backend.md). A path nobody serves is 404; a path served
// under other methods is 405, with the methods it takes.

export function createRouter(routes) {
  const table = routes.map((route) => ({
    ...route,
    pattern: new RegExp(`^${route.path.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`),
  }));
  return (method, pathname) => {
    const matches = table.map((route) => [route, route.pattern.exec(pathname)]).filter(([, match]) => match);
    if (!matches.length) return { status: 404 };
    const found = matches.find(([route]) => route.method === method);
    if (!found) return { status: 405, allow: [...new Set(matches.map(([route]) => route.method))].join(', ') };
    const [route, match] = found;
    const params = {};
    try {
      for (const [name, value] of Object.entries(match.groups ?? {})) params[name] = decodeURIComponent(value);
    } catch {
      return { status: 404 }; // a broken %-escape names nothing
    }
    return { route, params };
  };
}
