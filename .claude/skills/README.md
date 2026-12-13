# Skills in this repo

| Skill | From | How to use it |
|---|---|---|
| weekly-list | This repo | Type `/weekly-list` to start this week's grocery list. |
| grill-me | [mattpocock/skills](https://github.com/mattpocock/skills) | Type `/grill-me` to have Claude question you about a plan until every decision is settled. Uses `grilling`. |
| grilling | mattpocock/skills | Used by `grill-me`. Claude can also start it when you ask it to "grill" you. |
| prototype | mattpocock/skills | Ask Claude to "prototype" an idea. It builds quick, throwaway code to answer one design question. |
| diagnosing-bugs | mattpocock/skills | Say "debug this" or "diagnose" when something is broken or slow. |
| handoff | mattpocock/skills | Type `/handoff` to write a summary so a new chat can continue the work. |

## Third-party skills

`skills-lock.json` records the exact version (git commit) of each skill copied from mattpocock/skills.

- Check for newer versions: `npx skills check`
- Update to the newest versions: `npx skills update`

Do not edit these skill folders by hand. An update replaces them.

The mattpocock/skills files use this license:

```text
MIT License

Copyright (c) 2026 Matt Pocock

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
