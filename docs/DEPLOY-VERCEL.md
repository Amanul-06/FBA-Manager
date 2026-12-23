# Put the app online with Vercel

You need the unzipped folder, Node.js, a MongoDB Atlas database and a Vercel account. GitHub is not needed.

**Cost:** Vercel's free Hobby plan is for [personal or non-commercial use only](https://vercel.com/legal/terms). This app runs a business, so the plan that fits is Pro, which is [$20 per user a month](https://vercel.com/docs/plans/hobby) before tax. Running the app on your own computer stays free.

## 1. Prepare MongoDB Atlas

1. Create a cluster in **AWS, Mumbai (ap-south-1)**. The app runs in Vercel's Mumbai region, and being close keeps it fast.
2. Under **Database Access**, add a user with a long generated password.
3. Under **Network Access**, add `0.0.0.0/0`. Vercel has no fixed address, so [Atlas needs this](https://mongodb.com/docs/atlas/reference/partner-integrations/vercel). Your database password is then the only lock, so make it long.
4. Use **Connect**, then **Drivers**, and copy the connection string. Put your password in it.

## 2. Deploy

Open a terminal in the `fba-manager` folder and run these one at a time:

```bash
npx vercel login
npx vercel link
npx vercel env add MONGODB_URI production
npx vercel env add SETUP_CODE production
npx vercel --prod
```

- `link` asks a few questions. Create a new project and accept the suggested settings.
- For `MONGODB_URI`, paste the connection string.
- For `SETUP_CODE`, make up a long code and keep it. It stops a stranger from creating the owner account before you do.
- The last command prints your app's address.

## 3. Create your account

Open the address, fill in the form and enter your setup code. If you already made an account while using the same database on your computer, sign in with that instead.

## Moving data you already have

If your data is in another database, choose **Settings, Backup & data, Download backup** in the old app. Then choose **Restore from file** in the online one.

## Changing the app later

Run `npx vercel --prod` again in the same folder. Your data is in MongoDB, so deploying doesn't touch it. After changing a value under Settings, Environment Variables in Vercel, deploy again too.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The app can't reach its database | Check `MONGODB_URI`, the password in it, and `0.0.0.0/0` in Atlas. Then deploy again. |
| Add SETUP_CODE to this project's Environment Variables | Run the `SETUP_CODE` line above, then deploy again. |
| Too many attempts | Wait 15 minutes. |
| A backup is refused as too large | Vercel accepts 4.5 MB for each upload. The app compresses backups first, so this takes years of records. If it happens, restore from your computer with the same `MONGODB_URI`. |

Only `Production` has the settings above, so test versions Vercel makes for other branches can't reach your data.
