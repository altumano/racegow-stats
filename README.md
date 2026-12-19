# RaceGOW stats

A static page: no server code and nothing to build. It reads the public sheet straight from Google.

**Put it online:** upload `index.html`, `style.css`, `app.js`, `source.js` and `parse.js` to any static host, such as GitHub Pages.

**Try it on your computer:** it needs a web address, so opening `index.html` as a file does not work. From this folder run `python3 -m http.server 4747` and open http://localhost:4747.

- Your alias, your friends, the copy of the sheet and the week-by-week history are stored in your browser. Clearing the site's data removes them.
- The sheet is re-checked at most once a day, or with "Check for updates".
- A week is added to the history only if you open the page that week.
- Full names, countries and past GOWs come from the separate pilot list. The drone is the latest "Build" text that says something.
