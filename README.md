# Calculator

A neumorphic (soft UI) calculator built with plain HTML, CSS and JavaScript — no frameworks, no build step. Just open `index.html` in a browser.

![HTML5](https://img.shields.io/badge/HTML5-E34F26?style=flat&logo=html5&logoColor=white)
![CSS3](https://img.shields.io/badge/CSS3-1572B6?style=flat&logo=css3&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat&logo=javascript&logoColor=black)
![No dependencies](https://img.shields.io/badge/dependencies-none-brightgreen?style=flat)

## Live Demo

**Try it live: [ayyaz-calculator.vercel.app](https://ayyaz-calculator.vercel.app)**

Deployed on Vercel from this repository — every push to `main` redeploys automatically.

## Features

- Soft neumorphic design with rounded display and soft shadows
- **Scientific mode** (`fx` toggle) — sin, cos, tan, log, ln, √, x², xʸ, π, e, brackets, +/− and 1/x, with a **DEG/RAD** angle toggle; both preferences are remembered
- **Copy result** — copy button or click the display, with toast + checkmark feedback
- Thousand separators on results (1,234,567) and long results shrink to fit instead of clipping
- **Dark mode toggle** — remembered between visits, follows your OS preference on first visit
- **History panel** — last 30 calculations saved in `localStorage`; click an entry to reuse its result, **export** it as a text file, or clear it
- Full arithmetic: `+` `-` `*` `/` `%` `^` and decimals, with correct operator precedence, brackets and implicit multiplication (`2π`, `3(4+1)`)
- Expression display (e.g. `125.5*5`) with the last calculation above it
- `AC` clear and `DEL` backspace, chained operations after `=`
- Percent handling (e.g. `200*10% = 20`) and friendly errors (e.g. "Cannot divide by 0")
- Keyboard support: numbers, operators, brackets, `^`, `Enter` for `=`, `Escape` for AC, `Backspace` for DEL
- Responsive mobile layout, button press animation
- Accessible: labelled buttons, `aria-live` display, visible focus ring, reduced-motion support
- Safe expression evaluation with a hand-written parser — no `eval()`

## Tech stack

| Layer | Technology |
| --- | --- |
| Markup | Semantic HTML5 |
| Styling | CSS3 with custom properties (design tokens for light/dark themes) |
| Logic | Vanilla JavaScript (ES6+), shunting-yard expression parser |
| Storage | `localStorage` for history, theme, scientific mode and angle unit |
| Tests | Node.js built-in test runner |

## Project structure

```
Calculator/
├── index.html               # Markup: toolbar, display, history panel, keypad
├── css/
│   └── style.css            # All styling, organised in numbered sections
├── js/
│   └── script.js            # All behaviour, organised in numbered sections
├── tests/
│   └── calculator.test.js   # Parser unit tests (Node)
└── README.md
```

Each file has a table of contents at the top, so you can jump straight to the part you want to read or change:

- **`css/style.css`** — design tokens (CSS variables for the light and dark themes), layout, toolbar, display, history panel, keypad, responsive tweaks and reduced-motion support.
- **`js/script.js`** — state, the expression parser, result formatting, input rules, actions (clear / delete / equals), history, theme, event wiring and init.

## How to run

Clone the repo and open `index.html` in any browser. No server or build step needed.

```bash
git clone https://github.com/AyyazMunawar/Calculator.git
cd Calculator
# then open index.html
```

> Note: history and theme use `localStorage`. If you open the file directly (`file://`) some browsers restrict storage per file; the calculator still works, the history just may not persist. Serving the folder (e.g. VS Code Live Server) avoids that.

## How to run the tests

The expression parser is unit-tested with Node's built-in test runner:

```bash
node --test tests/calculator.test.js
```

## What I learned

- Neumorphic shadows (paired light/dark box-shadows, inset pressed states)
- Theming with CSS variables — dark mode is just a second set of tokens
- Tokenizing and evaluating expressions with the shunting-yard algorithm
- Handling edge cases: unary minus, trailing operators, repeated decimals, floating-point noise (`0.1 + 0.2`)
- Extending the parser: right-associative power, functions, constants, brackets and implicit multiplication
- Clipboard API with a fallback for non-secure contexts, and generating a downloadable file with `Blob`
- Persisting small state with `localStorage`, with safe fallbacks
- Writing readable, sectioned code with a table of contents per file

## License

MIT — free to use and modify.
