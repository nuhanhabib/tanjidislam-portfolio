# Tanjid Islam: portfolio website + admin panel

| Folder | What it is |
| --- | --- |
| `client/` | The public website visitors see (`public/` files, `templates/` page layouts) |
| `admin/` | The admin panel, opened at `/admin` |
| `server/` | Shared by both: MySQL tables (Sequelize), login, saving, SEO |
| `data/content.json` | Starting content. Copied into MySQL once, the first time. After that MySQL is used |

## Start on your computer
You need [Node.js](https://nodejs.org) 20 or newer and a running MySQL (XAMPP, MySQL Workbench, …).

On Windows, double-click `start-website.bat`. Or in a terminal:

    npm install
    copy .env.example .env      (Mac/Linux: cp .env.example .env)
    (fill in your MySQL user and password in .env)
    npm run setup               (creates the database, tables and first content)
    npm start

- Website: http://localhost:8000
- Admin: http://localhost:8000/admin (the first time, you choose a password)

## Put it online with Vercel
1. Get an online MySQL database. MySQL on your own computer cannot be reached by Vercel.
2. Import this repository in Vercel. Framework preset: **Other**. Leave the build settings empty.
3. In Settings → Environment Variables add `DATABASE_URL` (`mysql://user:password@host:3306/name`), `DB_SSL` = `true`
   and `ADMIN_PASSWORD` (10+ characters). If your database gives you a CA certificate, paste it in `DB_SSL_CA`. Then redeploy.

Tables and first content are created by themselves. Without a database the website still shows `data/content.json`, but the admin is locked.
Any host that runs Node also works: `npm install`, set the same variables, `npm start`.

## Images
Paste a link in the admin: a Google Drive file shared with "Anyone with the link", or an image address (https) from any website.
Uploaded files up to 4 MB are stored in MySQL. Bigger videos: use a Drive link.

## Clients and reviews
Both rows slide from right to left. In the admin, **Clients** holds the logos and **Reviews** holds the cards.
A review card shows the client's own words; until there are any, it shows a short note about the work.

## Light and dark mode
Visitors switch with the button in the menu. Choose the starting mode in the admin under Site & profile.

## Updating a website that is already online
Upload the new files, click **Run NPM Install**, and restart. The database is brought up to date by itself, and a backup is made first (Settings → backups).

## Contact form
Every message is saved in the admin under **Messages** and emailed to the address under **Contact**.
- Easiest: get a free access key at https://web3forms.com with your email address and paste it in the admin under **Contact → Web3Forms access key**.
- Without a key, cPanel hosting: works without settings (it uses the hosting's own mail program). Set the website address in the SEO tab, the emails come from `website@your-domain`.
- Better delivery, or on your own computer: turn on 2-Step Verification in your Google account, create an app password (https://myaccount.google.com/apppasswords),
  then set `MAIL_USER` (your Gmail address) and `MAIL_PASSWORD` (the app password) and restart.
- **Messages → Send me a test email** shows if it works, or why not.

## SEO
Every project has its own page at `/project/…`, with its own headline, description, image text and share image.
The admin's SEO tab has a check-up, the home page settings, all projects, and Google Search Console. `/sitemap.xml` and `/robots.txt` update by themselves.

## Forgot the password?
Online: change `ADMIN_PASSWORD` and redeploy. On your computer: put `ADMIN_PASSWORD=…` in `.env` and restart.
