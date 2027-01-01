# Business signup on physical phones

Run both plans in a fresh signed-out tab for each phone. Record the build, phone model, OS, browser version and outcome in the release notes. A Chromium touch viewport or desktop WebKit run covers browser behaviour only. Mark a physical check as passed only after using the phone.

| Phone and browser | Free Business | Paid Business |
| --- | --- | --- |
| iPhone with Safari | A–D, F | A–F |
| Android with Chrome | A–D, F | A–F |

Use synthetic business details. On production, stop before **Create my account** and leave consent boxes unchecked. Run F only in a test environment with isolated email capture, synthetic accounts and invoicing disabled.

| Check | Expected result |
| --- | --- |
| A. Start in portrait from Subscriptions → Business. Rotate to landscape for Free. Choose **Stay in portrait** for Paid, then rotate. | The rotation prompt appears once. The form and package summary stay side by side and fit at Auto in both orientations. |
| B. Enter a business name, industry and full name. Try `abc` as the contact number, then replace it with a valid test number. | The invalid entry blocks Continue. The corrected number lets you reach step two. |
| C. Focus the account email, show the OS keyboard and rotate twice. On Paid, repeat with the billing address. | The focused field stays reachable. The keyboard and rotation prompt never obscure it. Text survives rotation. |
| D. Dismiss the keyboard. Use Safari’s back swipe or Android’s Back gesture. Use browser Forward, then the page’s own Back and Continue controls. | Back moves one step. All business details and the selected plan survive. Forward restores the account email. No account is created. |
| E. Change the invoice email, switch monthly to yearly, change hosting and repeat D. | The sign-in and invoice addresses stay distinct. Both steps show the edited plan, annual software price and selected extras. The updated price needs fresh approval. |
| F. Submit to a test inbox with a typo. Correct the email, resend and open the latest verification link. | Verification uses the corrected email. Free opens the intended destination. Paid shows the activation status with the separate invoice address unchanged. |

For repeatable local regression coverage, run `node scripts/verify-free-business-access.cjs`. It intercepts account requests and writes screenshots to `.next/free-business-validation`.
