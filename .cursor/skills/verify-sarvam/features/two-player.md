# Two-player match

Two readers share one device or join from two with a code. Each picks lawyer or judge and AI fills the empty seats.

## Sub-features

- Two lawyers: an AI judge gives the verdict.
- Two judges: AI lawyers argue, an AI judge votes third and the majority wins.
- One of each: an AI lawyer argues the other side and the human judge decides.
- Join codes: a second browser joins, each player acts only on their turn and votes stay hidden until the end.

## How to get to it (user POV)

Choose **Browse cases**, then **Two players** on either case. For separate devices, choose **Create join code**, then enter the code under **Browse cases** in another browser.

## Driving it with Playwright

- **Run all role pairs.** Use `npm run test:e2e -- match room`. Confirm the first judge's vote is hidden from the second and a failed AI turn can be retried.

## Gotchas

One-device matches live in the page only, so refreshing starts over. Two tabs of one browser count as one player, so use separate contexts for join codes. Codes are hidden without shared storage. A deployment with a provider may charge for AI turns. Without a key, turns are labeled scripted or word matching.
