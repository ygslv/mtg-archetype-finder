# Test fixtures

The `*.log.gz` files are trimmed copies of sanitised MTG Arena `Player.log` captures from
[manasight-corpus](https://github.com/frankfaustino/manasight-corpus) (commit
`92f1c57b2ca73066111f859301ffcb08e380e6b0`; the original `manasight/manasight-corpus` repository is
no longer public), used under the MIT license:

| Fixture                         | Source file                                                    |
| ------------------------------- | -------------------------------------------------------------- |
| `standard-bo1.log.gz`           | `corpus/session_2026-02-23_0000_standard-bo1.log.gz`           |
| `standard-bo3.log.gz`           | `corpus/session_2026-03-11_2124_trad-standard-bo3.log.gz`      |
| `detailed-logs-disabled.log.gz` | `corpus/session_2026-03-15_1157_detailed_logs_disabled.log.gz` |

They were trimmed with `scripts/trim-fixture.ts` (only the lines the parser reads are kept) and
checked again for account data: user ids, names and session ids are `<redacted>`.

Never add a raw `Player.log` of your own: it contains account ids and tokens.

```
MIT License

Copyright (c) 2026 Enthrall Computing, LLC

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and
associated documentation files (the "Software"), to deal in the Software without restriction,
including without limitation the rights to use, copy, modify, merge, publish, distribute,
sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or
substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT
NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM,
DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT
OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
