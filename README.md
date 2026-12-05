# LabelCrafter

LabelCrafter turns packing slip PDFs from platforms such as Etsy and Shopify into clean, printable address labels, then exports them to a Word document.

Your address, processed—not stored. We process customer addresses in real time when needed, without permanently storing them in our database. Less data retained means greater privacy for your customers.

## What it does

- Upload one or more Etsy or Shopify packing-slip PDFs
- Extract the shipping address from the document text
- Show a live preview of each label
- Adjust size, position, and spacing for better print alignment
- Export the formatted labels to a Word document

## How to use it

1. Install dependencies:
   ```bash
   npm install
   ```

2. Start the app:
   ```bash
   npm run dev

   start the server:
   node server.js

   Start the webhook
   stripe login

stripe listen --forward-to localhost:5000/api/webhook
   ```

3. Open the local URL shown in the terminal.

4. Drag and drop a PDF file into the upload area, or click to browse for a file.

5. Review the extracted address in the preview pane.

6. Use the preview controls to:
   - adjust the scale of labels
   - move labels globally or individually
   - change line spacing for better readability

7. Export the final result as a Word document when you are satisfied with the layout.

## Where to get Shopify packing slips

If you are using Shopify, you can generate packing slips from the Shopify admin:

- Go to Orders
- Open the order you want
- Choose Print packing slip
- If needed, print to PDF from your browser so you can upload the file here

You can also generate packing slips from the fulfillment screen for fulfilled orders, depending on your workflow.

## Development

Run the tests:
```bash
npm test
```

Build for production:
```bash
npm run build
```

## Stripe billing setup

Apply `supabase .sql files` to the Supabase project. Keep the existing `user_tiers` row and RLS policies; configure the server with a Supabase secret API key (`sb_secret_...`) in `SUPABASE_SECRET_KEY` to write billing fields.

In Stripe test mode, create two products and recurring monthly prices:

1. Create Hobby with a $5 USD monthly recurring price.
2. Create Unlimited with a $10 USD monthly recurring price.
3. Add the resulting Price IDs to the server environment.
4. Create a webhook for `/api/stripe-webhook` and subscribe to `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, and `invoice.payment_failed`.
5. Add the webhook signing secret and test the complete flow before switching to live mode.


For local development, set `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `STRIPE_SECRET_KEY`, and the Stripe price IDs in `.env.local`. Use `APP_URL=http://localhost:5173` and `CLIENT_ORIGIN=http://localhost:5173`, then run the Vite app and `node server.js` separately. The Vite `/api` proxy forwards billing calls to the local server. Never expose the Supabase secret API key, Stripe secret key, or webhook secret through `VITE_` variables.

