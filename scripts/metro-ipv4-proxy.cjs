const net = require("net");

const server = net.createServer((client) => {
  const target = net.connect({ host: "::1", port: 8081 });
  client.pipe(target);
  target.pipe(client);

  const close = () => {
    client.destroy();
    target.destroy();
  };

  client.on("error", close);
  target.on("error", close);
});

server.listen(8081, "127.0.0.1", () => {
  console.log("proxy ready");
});
