// Local stand-in for the Recamán app (recamans.vercel.app), which the site
// proxies at /recamans. It echoes the path and query it was asked for, so the
// tests can check what the rewrite forwarded without leaving localhost.
const http = require('http');

const port = Number(process.argv[2] || 3201);

http
  .createServer((req, res) => {
    if (!req.url.startsWith('/recamans')) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html><title>recamans stub</title><p id="upstream">${encodeURI(req.url)}</p>`);
  })
  .listen(port);
