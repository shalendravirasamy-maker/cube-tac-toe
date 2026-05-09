import nodemailer from 'nodemailer';

export async function sendReport(htmlContent, reportDate, newCount) {
  const transporter = nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: process.env.GMAIL_USER,
      pass: process.env.GMAIL_APP_PASSWORD,
    },
  });

  const subject = newCount > 0
    ? `SA Car Alert — ${reportDate} — ${newCount} new listing${newCount === 1 ? '' : 's'}`
    : `SA Car Alert — ${reportDate} — Errors to review`;

  await transporter.sendMail({
    from: `"SA Car Alert" <${process.env.GMAIL_USER}>`,
    to: process.env.REPORT_EMAIL_TO,
    subject,
    html: htmlContent,
  });
}
