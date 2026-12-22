import { Webhook } from 'svix';
import Stripe from 'stripe';
import User from '../models/User.js';
import Purchase from '../models/Purchase.js';
import Course from '../models/Course.js';

// Clerk webhook handler (expects express.raw({ type: 'application/json' }))
export const clerkWebhooks = async (req, res) => {
  try {
    const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(500).json({ success: false, message: 'CLERK_WEBHOOK_SECRET is not configured' });
    }

    const whook = new Webhook(webhookSecret);
    const payload = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : JSON.stringify(req.body);

    const headers = {
      'svix-id': req.headers['svix-id'],
      'svix-timestamp': req.headers['svix-timestamp'],
      'svix-signature': req.headers['svix-signature'],
    };

    const event = whook.verify(payload, headers);
    const { data, type } = event;

    switch (type) {
      case 'user.created': {
        const name = `${data.first_name || ''} ${data.last_name || ''}`.trim() || 'User';
        const userData = {
          _id: data.id,
          email: data.email_addresses?.[0]?.email_address || '',
          name,
          imageUrl: data.image_url || '',
        };
        await User.findByIdAndUpdate(data.id, userData, { upsert: true, new: true });
        res.json({ success: true });
        break;
      }

      case 'user.updated': {
        const name = `${data.first_name || ''} ${data.last_name || ''}`.trim() || 'User';
        const userData = {
          email: data.email_addresses?.[0]?.email_address || '',
          name,
          imageUrl: data.image_url || '',
        };
        await User.findByIdAndUpdate(data.id, userData, { upsert: true });
        res.json({ success: true });
        break;
      }

      case 'user.deleted': {
        await User.findByIdAndDelete(data.id);
        res.json({ success: true });
        break;
      }

      default:
        res.json({ success: true, ignored: true });
        break;
    }
  } catch (error) {
    console.error('Clerk webhook error:', error.message);
    res.status(400).json({ success: false, message: error.message });
  }
};

// Stripe webhook handler (expects express.raw({ type: 'application/json' }))
export const stripeWebhooks = async (req, res) => {
  const sig = req.headers['stripe-signature'];
  const stripeSecret = process.env.STRIPE_SECRET_KEY;
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

  if (!stripeSecret || !webhookSecret) {
    return res.status(500).json({ success: false, message: 'Stripe environment variables are not configured' });
  }

  const stripeInstance = new Stripe(stripeSecret);
  let event;

  try {
    event = stripeInstance.webhooks.constructEvent(req.body, sig, webhookSecret);
  } catch (err) {
    console.error('Stripe signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  try {
    switch (event.type) {
      case 'payment_intent.succeeded': {
        const paymentIntent = event.data.object;
        const paymentIntentId = paymentIntent.id;

        const sessionList = await stripeInstance.checkout.sessions.list({
          payment_intent: paymentIntentId,
        });
        const purchaseId =
          paymentIntent.metadata?.purchaseId ||
          sessionList.data[0]?.metadata?.purchaseId;

        if (!purchaseId) {
          console.warn('Stripe payment_intent.succeeded missing purchaseId metadata');
          break;
        }

        const purchaseData = await Purchase.findById(purchaseId);
        if (!purchaseData) break;

        if (purchaseData.status !== 'completed') {
          await Course.findByIdAndUpdate(purchaseData.courseId, {
            $addToSet: { enrolledStudents: purchaseData.userId },
          });
          await User.findByIdAndUpdate(purchaseData.userId, {
            $addToSet: { enrolledCourses: purchaseData.courseId },
          });
          purchaseData.status = 'completed';
          await purchaseData.save();
        }
        break;
      }

      case 'payment_intent.payment_failed': {
        const paymentIntent = event.data.object;
        const paymentIntentId = paymentIntent.id;

        const sessionList = await stripeInstance.checkout.sessions.list({
          payment_intent: paymentIntentId,
        });
        const purchaseId =
          paymentIntent.metadata?.purchaseId ||
          sessionList.data[0]?.metadata?.purchaseId;

        if (purchaseId) {
          await Purchase.findByIdAndUpdate(purchaseId, { status: 'failed' });
        }
        break;
      }

      default:
        break;
    }

    res.json({ received: true });
  } catch (error) {
    console.error('Stripe webhook processing error:', error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};
