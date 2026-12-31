# AB-P0A-002 · SDK checkpoint and two OpenCode services

[Environment and methodology](../../../docs/evidence.md) · [Reproduction commands](../../../README.md)

2026-12-30 UTC. All seven scripted cases passed in 2.186 s including the saved-cursor test (515.52 ms). Both independent OpenCode services reported `connected`. Authenticated method trace, omitting credentials and transient endpoint:

```text
10:46:37.083 A server/discover 2026-07-28
10:46:37.111 A tools/list 2026-07-28
10:46:37.724 B server/discover 2026-07-28
10:46:37.736 B tools/list 2026-07-28
```

No OpenCode watch or inference. No artifacts retained outside the repository.

After requiring the revision on discovery as well as tool listing, a clean `npm ci` rerun at 10:47 UTC passed the type check, both connection checks and all seven SDK tests (2.194 s). Final rerun SHA-256:

```text
5d658cda68f664ef6ac37738afc890ab01e3483aa0213548397735e8b545b25a  lab.ts
5c3421605d0ed4d72d9474bafdd7f299003f60247b70855e3f60a4cc54349a70  lab.test.ts
15f69d6dd86d6d741ceab7d891816548e04edc23d2a9aadbbb86b0dbe0b86703  smoke.sh
13036ae074377148220c32a0e960858f92fa68ac5649050fafd26f93f4b065ff  test.sh
7eb4b86a38723447b6be19e22ce9eb99a83a4d72f9c24a925f96c0e7c3c9df80  package-lock.json
```
