# Handoff Card patch to this runtime

Base: `caller/runtime` of the Citation Notary repo at commit 750b485, which is the browser
runtime of `agentic-web` commit 588a6b1 (toolbox agents), Apache-2.0 (`LICENSE.txt`).
Four files change; every change is marked `Handoff Card` in a comment.

| File | Change | SPEC |
|---|---|---|
| `engine.js` `_makeCtx` | the context carries `handoff` (the card host's `PeerHandoff`, `src/peer.js`, or `null`) and `askVisitor` (the existing dialog queue, so row dialogs pause the message deadline like a consent card) | §7.1 |
| `runner.js` remote call, caller is the card host (`isTop`) | the origin consent card gets no request text (`handoff: true`); after the holder agrees and the runtime has read the peer manifest, `beforePeerCall` shows the row dialog and returns the request text composed by code, which replaces the model's text; no private context goes to the peer; after the peer answers, `afterPeerCall` writes it to the card verbatim after the holder confirms | HC-8 to HC-14 |
| `runner.js` remote call, caller is a peer network (`!isTop`) | `checkFurtherHop` refuses a further hop whose text carries card lines or the Handoff header | §4.2 per hop |
| `llm.js` `scriptedCompletion`, `runner.js` model call | scripted demo model (step 7): with the `browser://mock` router, an agent's `x-scripted` (`steps` = tool calls in order, `reply` = answer templates, chosen by the request and by what the tools said (`result`), with `{request}`, `{tool}`, `{tool.key}`, `{tool.key\|lines}`) replaces the generic "(mock summary)" with a readable answer; ignored by a real model; without `x-scripted` the old mock runs | plan §6 path without a key |
| `ui.js` trace listener | a `composition_skip` note (a network already in this request, found while the tool table is built) is also said in the chat ("Not called: … would be a loop"), not only in the runtime log; checked by `e2e/runtime_sec6.py` | [AW] §6 visible errors |

With `engine.handoff` unset the runtime behaves as before, apart from the cycle line in the chat.
