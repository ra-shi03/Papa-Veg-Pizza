// Publishes the Papa Veg Pizza text of every page under Super Admin > Pages & Social Media, so the customer app and the
// delivery app show real content instead of an empty page or another brand's template:
//   customer app : About Us, Terms & Conditions, Privacy Policy, Refund Policy, Shipping Policy, Cancellation Policy
//   delivery app : Terms & Conditions (terms_delivery), Privacy Policy (privacy_delivery)
//   store panel  : Terms & Conditions (terms_store), Privacy Policy (privacy_store)
//   franchise panel: Terms & Conditions (terms_franchise)
// (FAQs are managed on their own page.)
//
// Run: node scripts/seed-pages.js           dry run: says what is saved now and what would be replaced
//      node scripts/seed-pages.js --apply   writes the pages (a page already written for Papa Veg Pizza is kept
//                                           unless you also pass --force; the old text of a replaced page is not kept)
// Have the text reviewed by your legal adviser before relying on it. Edit any page afterwards in the Super Admin panel.
import mongoose from 'mongoose';
import { connectDB } from '../src/config/db.js';
import { FoodPageContent } from '../src/modules/food/admin/models/pageContent.model.js';
import { DEFAULT_TERMS_CONTENT, upsertLegalPage, upsertAboutPage } from '../src/modules/food/admin/services/pageContent.service.js';
import { plainTextToLegalHtml } from '../../Frontend/src/modules/Food/utils/legalContentFormat.js';

const BRAND = 'Papa Veg Pizza';

const PRIVACY = `
# About This Policy
- This Privacy Policy explains what ${BRAND} collects when you use our customer app and website, why we collect it and the choices you have.
- By using the app you agree to this policy. If you do not agree, please do not use the app.

# What We Collect
- **Account details:** your name, mobile number and, if you give it, your email. You sign in with your mobile number and a one-time password (OTP).
- **Delivery details:** the addresses you save and the location you choose or share so we can find the nearest ${BRAND} store and deliver to you.
- **Order details:** what you ordered, the store that made it, bill amounts, coupons used, delivery code, and the status of each order.
- **Payment details:** which payment method you used and whether the payment succeeded. Card, UPI and bank details are handled by our payment gateway. We never see or store your full card number, CVV or UPI PIN.
- **Help and feedback:** the messages, photos and ratings you send us about an order.
- **Device details:** your device type, app version and a notification token, so we can send order updates.

# How We Use It
- To take, prepare and deliver your orders, and to show you the live status of each order.
- To process payments, wallet balance, refunds and coupons.
- To send order updates by notification, SMS or call, and to answer your help requests.
- To keep the app safe, prevent fake or fraudulent orders, and meet legal and tax duties.
- To improve our menu, offers and service. We use totals and trends for this, not your personal details.

# Who Sees Your Information
- **The franchise outlet** that prepares your order sees your name, phone number, delivery address, order and any note you wrote, only so it can make and hand over your order.
- **The delivery partner** who brings your order sees your name, phone number, delivery address and delivery code. They see them only for the delivery. They may take a photo of the handover as proof of delivery.
- **Service providers** such as payment gateways, SMS and notification services, and map services receive only what they need to do their job for us.
- **Authorities** when the law requires it.
- We do not sell your personal data.

# Location
- We use your location only to find stores near you and to deliver your order. You can turn location permission off in your phone settings, and enter your address by hand instead.
- Your delivery partner's live location is shown to you while your order is on its way.

# How Long We Keep It
- We keep your account and order history while your account is active, and for as long as tax, accounting and dispute rules require after that.
- Messages and photos you send for an order are kept for as long as needed to look into the issue.

# Keeping It Safe
- Data is sent over secure connections, and access inside the company is limited to people who need it.
- No system is perfectly secure. Never share your OTP or delivery code with anyone except the delivery partner at the door.

# Your Choices
- You can see and correct your name, phone, email and addresses in the **Account** section.
- You can turn off notifications in your phone settings. Order updates may still show inside the app.
- You can ask us to delete your account from the Account section of the app. Records we must keep by law, such as bills, are kept.

# Children
- The app is meant for adults. Children should use it only under the supervision of a parent or guardian.

# Changes to This Policy
- We may update this policy from time to time. The date at the top of this page shows when it was last changed.
- If you keep using the app after a change, you accept the updated policy.

# Contact Us
- Questions about your data? Open **Help and Support** in the app and we will get back to you.
`.trim();

const REFUND = `
# About This Policy
- This policy explains when and how you get your money back for an order placed on the ${BRAND} app.

# When You Get a Refund
- **Cancelled order:** if your order is cancelled before it is prepared, or the store cannot make it, you get the amount you paid back.
- **Payment taken but no order placed:** the money is returned automatically to the same payment source.
- **Wrong, missing or poor-quality item:** report it in **Help and Support** within 15 minutes of delivery, with clear photos. After we check, you may get a replacement, store credit or a refund.
- **Order not delivered:** if your order did not reach you, tell us from **Help and Support**. After we check, you get a refund of what you paid.
- **Rejected order:** if the store rejects your order, the full amount comes back to you.

# When There Is No Refund
- You changed your mind after the kitchen started preparing your order.
- The address or phone number you gave was wrong, or nobody was available to take the delivery.
- A complaint made after the reporting time, or without the photos we asked for.
- Taste preferences alone, when the food was made and served correctly.

# How Much You Get Back
- You get back the food, taxes and fees you paid for the affected order or item, less any cancellation fee that applied when you cancelled.
- A part of an order can be refunded when only some items are affected.
- Money you paid from your wallet is returned to your wallet. Cash on delivery orders have nothing to refund unless you already paid part of the bill online.

# How Long It Takes
- Approved refunds go back to the original payment source (card, UPI, net banking or wallet).
- Please allow 3 to 5 working days for the money to show in your account. Some banks take a little longer.
- Refund requests must be made within the refund window shown in the app after the order.

# How to Ask
- Open **My Orders**, choose the order and tap **Help and Support**, or write to us from the Help section.
- Tell us the order number and the problem, and add photos if an item was wrong, missing or damaged.
- You can follow the status of your request in the app.

# Coupons and Rewards
- A coupon used on a cancelled order may be given back, as long as it is still valid.
- Reward codes and coupons have no cash value and are not refunded in cash.

# Contact Us
- Not happy with the decision? Reply on the same request in **Help and Support** and we will look at it again.
`.trim();

const SHIPPING = `
# Where We Deliver
- We deliver from ${BRAND} stores to addresses inside each store's delivery area. Enter your address and the app shows the stores that can deliver to you.
- If no store serves your address, the app tells you before you pay.

# Delivery Time
- The delivery time shown in the app is an estimate. It depends on how busy the kitchen is, the distance, traffic and the weather.
- Pizzas are made fresh after you order, so please allow for preparation time as well as the ride.
- You can follow your order in **My Orders** from the kitchen to your door.

# Delivery Charges
- The delivery fee depends on the distance between the store and your address. Free delivery applies above the order value shown in your cart.
- The cart and your bill show every charge that applies before you pay: food, taxes, handling, packaging, platform and delivery fees, and any discount.

# Who Delivers
- Orders are delivered by delivery partners of ${BRAND}.
- You can follow your delivery partner and your order status in **My Orders** while it is on its way.

# Receiving Your Order
- Be at your address with your phone switched on. The delivery partner may call you.
- Give the **delivery code** to the delivery partner only when your order is in your hands. Do not share it earlier or with anyone else.
- The delivery partner may take a photo at handover as proof of delivery.
- Check the order when it arrives. If something is wrong, tell us in **Help and Support** within 15 minutes.

# If We Cannot Deliver
- If we cannot reach you, the address is wrong, or nobody takes the order, the delivery partner waits for a short time and then the order may be marked delivered or cancelled. The cancellation rules apply.
- If the store has to cancel because of a problem on our side, you get the full amount back.

# Pickup Orders
- Choose pickup to collect your order from the store yourself. Collect it at the time shown, and have your order number ready.
- An order that is not collected may be cancelled.

# Delays Outside Our Control
- Heavy rain, strikes, festivals, road closures and other events outside our control can slow down or stop deliveries. We will keep you updated in the app.

# Contact Us
- Problem with a delivery? Open **Help and Support** in the app.
`.trim();

const CANCELLATION = `
# About This Policy
- This policy explains how and when you can cancel an order placed on the ${BRAND} app.

# Cancelling Your Order
- You can cancel an order from **My Orders** while the cancel option is shown for it.
- Once the kitchen has started preparing your pizza, it may no longer be possible to cancel, because the food is already made for you.

# Free Cancellation Window
- When you place an order, the app shows the free cancellation window for it. If you cancel inside that window, you are not charged a cancellation fee.
- After the window, a cancellation fee shown in the app may be kept from a prepaid order. Cash on delivery orders are never charged a cancellation fee.
- Your order follows the cancellation rules that were shown when you placed it.

# What You Get Back
- When you cancel a prepaid order, the amount you paid, less any cancellation fee, goes back to your original payment source within 3 to 5 working days.
- A coupon used on an order you cancel may be given back if it is still valid.
- See the **Refund Policy** for the full refund rules.

# When We Cancel
- A store may cancel if it is closed, too busy, out of an ingredient, or cannot deliver to your address. You are told in the app, and you get the full amount back.
- We may cancel orders we believe are fake or placed to misuse an offer.
- If a payment fails or is not confirmed, the order is not placed. Any money taken is returned automatically.

# Orders That Cannot Be Cancelled
- Orders already out for delivery or delivered.
- Orders where the delivery partner could not hand over the order because the address was wrong or nobody was available.

# Scheduled Orders
- A scheduled order can be cancelled while the cancel option is shown in **My Orders**. Once the kitchen starts preparing it, it may no longer be possible.

# Bulk and Party Orders
- A bulk or party order is confirmed by the store. The cancellation and refund terms are shown when the store confirms it.

# Repeated Cancellations
- If an account cancels orders again and again after the food is made, we may take action on that account, including limiting or closing it.

# How to Cancel
- Open **My Orders**, choose the order and tap **Cancel order**. If you cannot see the option, use **Help and Support** straight away.
`.trim();

const DELIVERY_TERMS = `
# About These Terms
- These Terms apply to you when you work as a delivery partner for ${BRAND} through the delivery app.
- By signing up and going online you agree to these terms and to the Privacy Policy for delivery partners.

# Who Can Deliver
- You must be 18 or older, with a valid mobile number, the identity documents we ask for, and a vehicle and (where needed) driving licence that are legal to use.
- Your account is approved after we check your documents. We may refuse or end an account if the information is wrong or incomplete.
- Your account is only for you. Do not let anyone else use your login, and never share your OTP.

# Payment Details
- Add your bank account or UPI details in the app. They are needed to go online and accept orders, and for payouts to reach you.
- Keep these details correct. If you change them, payouts wait 24 hours after the change for your safety.

# Going Online and Accepting Orders
- You choose when to go online. Orders are offered to nearby partners, and you can accept or skip an order.
- Once you accept an order, complete it. Leaving an accepted order without a good reason can lead to a warning or a block.
- Your delivery wallet (money you recharged minus the cash you collected on delivery) must be at least the minimum set by your franchise outlet before you can accept orders. The app shows what is needed.

# Pickup
- Go to the store shown, and ask for the order number in the app.
- Check that the order is complete and sealed. Take a clear **photo of the bill** at pickup. The photo is needed to confirm pickup.
- Do not open, taste or swap any order.

# Delivery
- Deliver to the address shown. Follow the road rules and ride safely. Do not use the phone while riding.
- Hand over the order only against the customer's **delivery code**. Never ask for or accept a code in advance.
- Take a clear **photo at handover** before you complete the delivery. The photo is needed to complete it.
- Be polite to customers and store staff. Abuse, threats or misbehaviour lead to a block.
- If you cannot reach the customer or the address is wrong, use the app to report it and wait as the app asks before leaving.

# Cash on Delivery
- When a customer pays cash, you collect exactly the amount shown, and the amount is added to the cash you hold.
- Deposit the cash you collected as the app asks. It is deducted from your delivery wallet until you deposit it. Do not keep, spend or short-pay customer cash.

# Earnings and Payouts
- Your earnings for an order are shown in the app. They are worked out only from orders that were delivered.
- Earnings become payable after a short hold of 24 hours after delivery.
- You request a withdrawal in the app, for the outlet you delivered for. The outlet pays you and records the payment with a bank reference (UTR).
- If a payment is marked paid but you did not receive it, tell us in the app within 7 days.
- Taxes, if any, are your responsibility as an independent partner.

# Safety, Accidents and Liability
- Ride carefully, wear a helmet and carry your documents. Do not deliver in unsafe conditions.
- If a delivery rider has an accident, the cost of the rider's recovery and treatment is borne by the franchisee outlet the rider delivers for.
- In case of any mishap, the store / outlet owner is responsible. The company is not responsible.

# Conduct and Blocking
- A franchise admin or the company can block an account for fake deliveries, cash misuse, bad behaviour, tampering with orders or breaking these terms.
- When an account is blocked you are signed out at once and orders you had not yet picked up are given to other partners.

# Independent Partner
- You work as an independent partner, not an employee of ${BRAND} or of any outlet. You use your own vehicle and phone, and you pay for your own fuel and upkeep.

# Changes to These Terms
- We may update these terms from time to time. The date at the top of this page shows when they were last changed.
- If you keep using the app after a change, you accept the updated terms.

# Contact Us
- Need help with an order or a payout? Use **Help and Support** in the delivery app.
`.trim();

const DELIVERY_PRIVACY = `
# About This Policy
- This Privacy Policy explains what ${BRAND} collects from delivery partners through the delivery app, why, and the choices you have.

# What We Collect
- **Your profile:** name, mobile number, address, date of birth, profile photo, vehicle details and the identity and driving documents you upload.
- **Bank and UPI details:** the account details you add so your payouts can reach you. They are kept securely and shown only to the people who must pay you.
- **Location:** your live location while you are online and during an order, so orders can be offered to nearby partners, customers can follow their delivery and you get directions.
- **Order activity:** the orders you were offered, accepted, picked up and delivered, times, distance, cash collected and deposited, earnings, and your wallet.
- **Photos:** the bill photo at pickup and the handover photo at delivery, kept as proof.
- **Device details:** your device type, app version and a notification token for order alerts.

# How We Use It
- To check and approve your account, and to offer you orders.
- To run each delivery: show the pickup and drop-off details, the customer's delivery code check, and your live position.
- To work out your earnings, cash and wallet, and to pay you.
- To keep customers, stores and riders safe, prevent fraud, and settle disputes with the bill and handover photos.
- To send order alerts and important notices.

# Who Sees Your Information
- **The customer** sees your name, phone number and live location while your order is on its way.
- **The franchise outlet** you deliver for sees your profile, documents, orders, cash, wallet and payout details.
- **The company** and the franchise admin can see rider records to approve, support or block accounts.
- **Service providers** such as map, notification and payment services receive only what they need.
- **Authorities** when the law requires it.
- We do not sell your personal data.

# Location
- Your location is used only while you are online or on an order. Go offline to stop sharing it.
- If you turn location permission off, the app cannot offer you orders.

# How Long We Keep It
- We keep your records while your account is active and as long as accounting, tax and dispute rules require afterwards.

# Keeping It Safe
- Your data is sent over secure connections and access is limited to people who need it. Never share your OTP.

# Your Choices
- You can see and update your profile and payout details in the app. Changing payout details delays payouts by 24 hours.
- You can ask to close your account from **Help and Support**. Records we must keep by law, such as earnings and payout records, are kept.

# Changes to This Policy
- We may update this policy from time to time. The date at the top of this page shows when it was last changed.

# Contact Us
- Questions about your data? Use **Help and Support** in the delivery app.
`.trim();

const STORE_TERMS = `
# About These Terms
- These Terms apply to you as a store manager or store team member using the ${BRAND} store panel for a franchise outlet.
- By signing in and using the panel you agree to these terms and to the Privacy Policy for stores.

# Your Account
- Your franchise admin creates your store manager account. Sign in with your own email and password, and change the temporary password when you first sign in.
- Your account is only for you. Do not share your password, and tell your franchise admin at once if you think it has been misused.
- You can see and act on your own store only. Orders and data of other stores are not open to you.

# Opening, Attendance and Duty
- Open the store in the panel only when you are ready to take orders, and close it when you cannot. A closed store does not receive orders.
- You must be clocked in as on duty to run the kitchen. Clock in and out from **My Attendance**.
- Kitchen staff do not have their own login. You add each kitchen staff member as a staff record, clock them in and out, and place them on a station (pizza chef, baking chef or packaging). Your franchise admin approves the staff record.

# Taking and Making Orders
- Accept or reject new orders promptly. An order that waits too long may be reported to the head office and can be cancelled.
- Every kitchen step is done by you for the person on the station: accept, assign, quality check, mark ready, pause or delay. Keep each order's status true to what is really happening.
- Make every order as the customer saw it. All food is 100% vegetarian: never mix in non-vegetarian items, and keep the kitchen clean and hygienic as the food safety rules require.
- If an item or ingredient is out, update the menu or stock so customers are not sold what you cannot make.

# Handover and Delivery
- Hand the order to the delivery partner only after confirming the order number in the panel. Check that the order is complete and sealed.
- Delivery is always done by ${BRAND} delivery partners. Do not hand an order to anyone else for delivery.
- A photo of the bill is taken at pickup. Make sure the bill matches the order.
- For pickup orders, hand the order to the customer who shows the order number.

# Pet Pooja (if you use it)
- Each store has its own Pet Pooja account. Your restaurant ID and keys are saved in the panel and stored securely.
- When it is on, your store's orders are sent to Pet Pooja and its accept, food ready and cancel actions update the order here. Keep your Pet Pooja details correct.

# Money and Payouts
- Online payments and cash on delivery deposits are settled by order, through the levels of the business: super admin, franchise, store, then riders and kitchen staff.
- Amounts are worked out only from delivered orders, with a 24 hour hold. Request payouts, and record each payment you make to riders and kitchen staff with a bank reference (UTR) that has not been used before.
- Keep your bank and payout details correct. After they change, payouts wait 24 hours.
- If a payee says a payment was not received, it is decided one level up within 7 days.

# Customers, Complaints and Reviews
- Reply to customer complaints politely and resolve them fairly. Franchise admin can see and follow up on them.
- Do not share customers' phone numbers or addresses with anyone, or use them for anything other than the order.

# Rider Safety and Liability
- Treat delivery partners with respect, and let them wait in a safe place.
- If a delivery rider has an accident, the cost of the rider's recovery and treatment is borne by the franchisee outlet the rider delivers for.
- In case of any mishap, the store / outlet owner is responsible. The company is not responsible.

# Conduct and Suspension
- Fake status updates, false stock, misuse of customer data, or breaking food safety rules can lead to a warning, suspension of your account or closing the store on the platform.
- Your franchise admin or the company may suspend an account that breaks these terms.

# Changes to These Terms
- We may update these terms from time to time. The date at the top of this page shows when they were last changed.
- If you keep using the panel after a change, you accept the updated terms.

# Contact Us
- Need help? Contact your franchise admin, or reach the head office from the panel.
`.trim();

const FRANCHISE_TERMS = `
# About These Terms
- These Terms apply to you as a franchise owner or franchise admin of ${BRAND}, when you use the franchise admin panel.
- They sit alongside your franchise agreement. If they differ from the signed agreement, the agreement decides.

# Your Account
- The head office creates your franchise admin account and gives you a temporary password. Change it when you first sign in, and keep your profile up to date.
- Your account is for you only. Do not share your password or let others use it.
- You can see and manage your own franchise and its stores only. Other franchises and stores are not open to you.

# Running Your Stores
- You add your stores in the panel and submit them for approval. A store can take orders only after the head office approves it and it is open.
- You create the store manager account for each store. Choose trusted people: they run the kitchen, orders and payouts of that store.
- You approve the kitchen staff records that store managers add. Kitchen staff do not have their own login: they are staff records run by the store manager.
- Set up the menu, prices, stock and offers your stores are allowed to manage, and keep them correct.

# Food Quality and Brand Rules
- ${BRAND} is 100% vegetarian. Your stores must never sell, store or prepare non-vegetarian items under the brand.
- Follow the recipes, food safety and hygiene standards of ${BRAND}, and the licences required by law (including FSSAI and GST) for each outlet.
- You are responsible for the conduct of your stores and their staff.

# Orders, Complaints and Customers
- Make sure your stores accept and prepare orders promptly. Repeated delays or rejections can lead to action by the head office.
- You handle customer complaints for your stores on the complaints desk: add notes, resolve and close them fairly.
- Customer details are shared with you only to run orders. Do not use them for anything else.

# Delivery Partners
- Delivery is done by ${BRAND} delivery partners. You can see the riders working for your franchise.
- You can set the minimum delivery wallet a rider must have to accept orders, and you can block or unblock a rider. A blocked rider is signed out at once and orders not yet picked up are given to other riders.
- Riders are independent partners, not employees of the company.

# Money and Payouts
- Online payments and riders' cash on delivery deposits reach the head office. Payouts then go down by hand: head office pays the franchise, the franchise pays its stores, and stores pay riders and kitchen staff.
- Amounts are worked out only from delivered orders, with a 24 hour hold. Each payment is recorded with a bank reference (UTR) that cannot be reused.
- Keep your bank details correct. After they change, payouts wait 24 hours.
- If a payee says a payment was not received, it is decided one level up within 7 days.

# Rider Safety and Liability
- If a delivery rider has an accident, the cost of the rider's recovery and treatment is borne by the franchisee outlet the rider delivers for.
- In case of any mishap, the store / outlet owner is responsible. The company is not responsible.

# Conduct and Suspension
- Fake records, misuse of customer data, serving food that breaks the rules, or not paying what is due can lead to a warning, a suspended store or a closed franchise account.

# Changes to These Terms
- We may update these terms from time to time. The date at the top of this page shows when they were last changed.
- If you keep using the panel after a change, you accept the updated terms.

# Contact Us
- Need help? Reach the head office from the panel.
`.trim();

const STORE_PRIVACY = `
# About This Policy
- This Privacy Policy explains what ${BRAND} collects from store managers through the store panel, why, and the choices you have.

# What We Collect
- **Your profile:** name, email, phone number, profile photo and the store you manage.
- **Attendance:** when you clock in and out, and the same for kitchen staff you manage.
- **Staff records:** the name, phone, station, leave and salary details you record for kitchen staff. Kitchen staff do not have a login.
- **Order and kitchen activity:** orders, status changes, quality checks, tasks, stock and the actions you take, with times.
- **Payout details:** your store's bank or UPI details, and payment records for riders and kitchen staff, including bank references (UTR).
- **Device details:** your browser or device type and a notification token for order alerts.

# How We Use It
- To run your store on the platform: show orders, run the kitchen, track attendance and keep stock right.
- To work out and record payouts, and to settle disputes.
- To send you order alerts and important notices.
- To keep the platform safe, prevent fraud and meet legal and tax duties.

# Who Sees Your Information
- **Your franchise admin** sees your store's orders, staff, attendance, stock, complaints and payout records, and your profile.
- **The head office (super admin)** can see store records across the platform to run, support and audit the business.
- **Customers and delivery partners** see only what an order needs: your store's name and address, and your store's phone number for the order.
- **Service providers** such as notification, map and payment services receive only what they need.
- **Pet Pooja**, if your store uses it, receives your store's orders. Your Pet Pooja keys are stored encrypted and are never shown again.
- **Authorities** when the law requires it.
- We do not sell your personal data.

# Customer Information
- You see customers' names, phone numbers and addresses only to prepare and hand over their orders. Do not copy, share or use them for anything else.

# How Long We Keep It
- We keep your records while your account is active and as long as accounting, tax and dispute rules require afterwards.

# Keeping It Safe
- Data is sent over secure connections, and access is limited to people who need it. Never share your password.

# Your Choices
- You can see and update your profile in the panel. Ask your franchise admin to correct store details you cannot change yourself.
- Ask your franchise admin if you want your account closed. Records we must keep by law, such as order and payout records, are kept.

# Changes to This Policy
- We may update this policy from time to time. The date at the top of this page shows when it was last changed.

# Contact Us
- Questions about your data? Contact your franchise admin, or reach the head office from the panel.
`.trim();

const ABOUT = {
  appName: BRAND,
  version: '1.0.0',
  description:
    `${BRAND} is a 100% vegetarian pizza brand. Every pizza is made fresh to order at a ${BRAND} store near you, from our pizzas, combos, sides and drinks, and brought to your door by our delivery partners.`,
  logo: '',
  features: [
    { icon: 'Heart', title: '100% Vegetarian', description: 'Every item on our menu is pure vegetarian, made with fresh toppings and cheese.', color: 'text-green-600 dark:text-green-400', bgColor: 'bg-green-100 dark:bg-green-900/30', order: 0 },
    { icon: 'Clock', title: 'Fresh and Hot', description: 'Your pizza is made after you order and delivered from the store closest to you.', color: 'text-orange-600 dark:text-orange-400', bgColor: 'bg-orange-100 dark:bg-orange-900/30', order: 1 },
    { icon: 'Users', title: 'Local Franchise Stores', description: 'Our stores are run by local franchise owners, so your order is made by a team in your own city.', color: 'text-blue-600 dark:text-blue-400', bgColor: 'bg-blue-100 dark:bg-blue-900/30', order: 2 },
    { icon: 'Shield', title: 'Safe and Simple', description: 'Pay online or in cash, follow your order live, and reach us any time from Help and Support.', color: 'text-purple-600 dark:text-purple-400', bgColor: 'bg-purple-100 dark:bg-purple-900/30', order: 3 },
  ],
};

const LEGAL_PAGES = [
  { key: 'terms', title: 'Terms & Conditions', text: DEFAULT_TERMS_CONTENT, app: 'customer' },
  { key: 'privacy', title: 'Privacy Policy', text: PRIVACY, app: 'customer' },
  { key: 'refund', title: 'Refund Policy', text: REFUND, app: 'customer' },
  { key: 'shipping', title: 'Shipping & Delivery Policy', text: SHIPPING, app: 'customer' },
  { key: 'cancellation', title: 'Cancellation Policy', text: CANCELLATION, app: 'customer' },
  { key: 'terms_store', title: 'Terms & Conditions for Stores', text: STORE_TERMS, app: 'store' },
  { key: 'terms_franchise', title: 'Terms & Conditions for Franchise Owners', text: FRANCHISE_TERMS, app: 'franchise' },
  { key: 'privacy_store', title: 'Privacy Policy for Stores', text: STORE_PRIVACY, app: 'store' },
  { key: 'terms_delivery', title: 'Terms & Conditions for Delivery Partners', text: DELIVERY_TERMS, app: 'delivery' },
  { key: 'privacy_delivery', title: 'Privacy Policy for Delivery Partners', text: DELIVERY_PRIVACY, app: 'delivery' },
];

// Written for Papa Veg Pizza already (this script, or the admin): kept unless --force
const isOurs = (doc) => /Papa Veg Pizza/i.test(String(doc?.legal?.content || doc?.about?.appName || ''));

await connectDB();
const apply = process.argv.includes('--apply');
const force = process.argv.includes('--force');
console.log(apply ? 'Writing pages...' : 'Dry run (nothing is written). Add --apply to write.');

for (const page of [...LEGAL_PAGES, { key: 'about', title: 'About Us', app: 'customer' }]) {
  const current = await FoodPageContent.findOne({ key: page.key }).lean();
  const saved = page.key === 'about' ? current?.about?.appName : current?.legal?.content;
  const state = !saved ? 'empty' : isOurs(current) ? `already ${BRAND}` : 'another brand / template text';
  const write = !saved || !isOurs(current) || force;
  console.log(`- ${page.app.padEnd(8)} ${page.key.padEnd(17)} ${state.padEnd(30)} -> ${write ? 'write' : 'keep'}`);
  if (!apply || !write) continue;
  if (page.key === 'about') await upsertAboutPage(ABOUT, null);
  else await upsertLegalPage(page.key, { title: page.title, content: plainTextToLegalHtml(page.text) }, null);
}
await mongoose.disconnect();
