// Node-test stand-in for the "cloudflare:workers" runtime module.
export class DurableObject {
  constructor(
    public ctx: unknown,
    public env: unknown,
  ) {}
}
