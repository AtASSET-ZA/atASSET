import PublicPageSchema from '../../components/PublicPageSchema';
import { ATASSET_CONTACT_EMAIL } from '../../lib/email-brand';
import { publicPageMetadata } from '../../lib/public-page-metadata';
import Link from 'next/link';
import { BILLING_ISSUER } from '../../lib/billing-shared';
import AppHeader from '../../components/AppHeader';
import LegalDocument from '../LegalDocument';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';


export const metadata = publicPageMetadata(
  '/terms-of-service',
  'Terms of Service',
  'Terms for atASSET accounts, Asset Registers, reports, role-based collaboration and marketplace services.',
);


const prohibitedUse = [
  'use the platform unlawfully, fraudulently, deceptively or in a way that harms another person;',
  'access, share or use an Asset Register outside the permissions and purpose given by its owner or administrator;',
  'upload information, documents, images or listings you do not have authority to use;',
  'present an atASSET estimate or report as a certified valuation, guaranteed price, approval or professional opinion;',
  'probe security, gain unauthorised access, introduce harmful code or interfere with normal operation;',
  'scrape, copy, reverse engineer or commercially exploit the platform or its data except where law or a written agreement permits it; or',
  'use atASSET to send spam, conduct unlawful direct marketing or facilitate an unlawful transaction.',
];

export default async function TermsOfServicePage() {
  return (
    <main data-legal-page>
      <AppHeader active="none" />
      <LegalDocument>
        <details id="acceptance" open>
          <summary><h2>1. Important information</h2></summary>
          <p>
            atASSET estimates help you make decisions. They are not certified valuations, proof of
            ownership or financial advice. Check important details before you act.
          </p>
        </details>
        <details id="accounts">
          <summary><h2>2. Accounts and access</h2></summary>
          <p>
            You must provide accurate account information, protect your login credentials and
            promptly report suspected unauthorised use. Use individual authorised access and do not share an Owner password with a Dealer or Supplier.
            You must take reasonable steps to prevent misuse; you are not automatically liable
            for an incident caused by atASSET's failure to meet its own obligations.
          </p>
          <p>
            An organisation or account administrator may invite staff and professionals, assign
            roles, change permissions and remove access. Each person must use an individual
            account where required and may access only the information and functions authorised
            for that role.
          </p>
        </details>
        <details id="control">
          <summary><h2>3. Asset Registers and sharing</h2></summary>
          <p>
            For a self-managed account, the owner or authorised administrator controls the Asset Register and decides who may
            view or contribute to it. Granting access does not transfer ownership of the asset or
            make atASSET the owner, custodian, agent or manager of the underlying asset.
          </p>
          <p>
            Owners must review permissions regularly. Removing access restricts future online access, but cannot recall completed reports,
            authorised snapshots, messages, downloaded files or disconnected offline copies.
            Recipients remain bound by privacy, confidentiality and purpose limitations.
          </p>
          <p>
            Dealer or Supplier funding, referral attribution and permission to manage an account are
            separate. Paying for an account does not transfer control of the Owner's records. An
            authorised Dealer or Supplier must act under their own identity and within the approved scope.
            If funding ends, continuation, notice and any read-only period follow the agreed
            plan and applicable law; the Owner may contact atASSET about independent access
            and export.
          </p>
          <h3>Business-hosted registers</h3>
          <p>
            Under a separately agreed Paid Business hosting arrangement, the business manages its
            client’s register, staff, disclosures and client communications. No independent Owner login
            is created. The business must document its authority, give required notices and agree how
            its client can obtain records. It pays the agreed hosting charge per client, based on active
            assets across that client’s registers, in addition to its own subscription.
          </p>
          <p>
            If hosting ends, we handle authorised export or return instructions through the business.
            Arrange the handover before access ends. There is no automatic takeover or transfer to a new
            account. Disputed authority requires verification. Nothing here restricts statutory access
            or correction rights.
          </p>
        </details>
        <details id="fees">
          <summary><h2>4. Subscriptions, fees and cancellation</h2></summary>
          <h3>Plans and renewal</h3>
          <p>
            The standard Owner trial runs for 30 days. Check the start and end dates and any different
            offer at signup. A trial alone does not authorise a charge. Select a paid plan to continue
            full access. After expiry use the available register download or contact us for help. Active
            asset limits span all registers on the plan and exclude sold and archived assets.
          </p>
          <p>
            Free Business includes 500 monthly action credits under the standard offer. Viewing uses
            none. The allowance resets monthly. Paid Business includes staff access and unlimited
            actions, subject to acceptable use. Client hosting and assisted services cost extra. Confirm
            the applicable limits, payment period and total before accepting.
          </p>
          <p>
            Monthly and annual invoices follow your accepted plan. An invoice does not authorise an
            automatic deduction. A billing hold delays invoicing. Confirm the start date and applicable
            charges before payments resume. For cancellation, give us the account and plan in writing.
            We will confirm the last access date, any final balance and export options.
          </p>
          <p>
            Where the electronic transaction cooling-off right applies, a consumer may cancel a service
            without penalty within seven days after concluding the agreement. Exceptions include
            services begun with the consumer’s consent during that period. Where applicable, refunds
            under that right are due within 30 days of cancellation. For fixed terms covered by section
            14 of the Consumer Protection Act, we give expiry notice 40 to 80 business days in advance.
            Unless you direct termination or expressly agree to another fixed term, the agreement then
            continues monthly.
          </p>
          <h3>Administration and savings fees</h3>
          <p>
            The monthly administration retainer reserves the agreed hours for that month. Unused time
            expires at month end subject to mandatory rights. Agree additional work and charges first. A
            savings fee requires a separate written agreement on the baseline, comparison period,
            evidence, agreed improvements and value of time saved.
          </p>
          <p>
            Deduct hosting, administration and agreed implementation costs from verified savings and
            agreed improvements. Count each benefit once. No fee applies to zero or negative net
            savings. Apply the agreed bands incrementally to the annual total. Review evidence
            quarterly, invoice six-monthly and reconcile annually with credit for earlier invoices.
            Raise disputed items with supporting records for review before final settlement.
          </p>
          <h3>Partner payments</h3>
          <p>
            A separately accepted partner agreement sets attribution, eligible receipts, deductions,
            payment thresholds and timing. Only one eligible partner of record applies per referral.
            Discounts, refunds and chargebacks reduce qualifying receipts. Own hosting, discounted
            client hosting and administration do not earn referral commissions. Agree any sale split per
            transaction.
          </p>
          <p>
            Before you commit to a paid service, the offer or written quote must identify the
            total price in South African rand, what is included, any active-asset or user
            limits, the billing period, payment method, activation conditions, renewal
            arrangements and cancellation terms. Only an accepted offer creates those charges; a
            planning document, draft price list or possible future feature is not an active
            subscription agreement.
          </p>
          <p>
            atASSET is not currently VAT registered and does not charge VAT on its own service
            fees. Those charges must not be represented as carrying VAT or as a VAT tax invoice.
            VAT-inclusive or VAT-exclusive views of asset values, customer invoices or
            Marketplace prices relate to those underlying figures and do not change atASSET's
            own VAT status. Any future VAT-registration change and its effect on fees must be
            disclosed before applicable charges are agreed or renewed.
          </p>
          <p>
            Account setup, data capture, managed administration, travel, inspections and
            professional valuation work may have separate agreed charges. Any prepaid-hour
            expiry, rollover restriction, additional-work rate or travel basis must be disclosed
            before purchase and remain subject to applicable law. A referral commission or
            discount funded by a Dealer or Supplier is governed by the separately accepted partner arrangement;
            it does not grant access to private records.
          </p>
          <p>
            You may send cancellation or billing questions to {ATASSET_CONTACT_EMAIL}. We will
            confirm the effective date and any refund or lawful amount due. Automatic renewal
            requires disclosure in the accepted offer and compliance with applicable notice
            rules; changes to these terms do not authorise an undisclosed debit or immediate
            price increase during a paid period.
          </p>
          <p>
            Applicable cooling-off, cancellation, refund and service-quality rights under South
            African consumer and electronic-transactions law are preserved. Where section 14 of
            the Consumer Protection Act applies, its fixed-term cancellation and expiry rules
            apply, including cancellation on 20 business days' notice and only a reasonable
            permitted cancellation charge. We do not impose a blanket "no refunds" rule or treat
            every annual payment as non-refundable. If a paid service is materially withdrawn
            and cannot be supplied as agreed, we will offer the remedy required by law.
          </p>
        </details>
        <details id="authority">
          <summary><h2>5. Acceptance and authority</h2></summary>
          <p>
            Review the sections on professional contributions, estimates, maintenance, sales,
            availability and liability before agreeing. Mandatory consumer and privacy rights remain protected.
          </p>
          <p>
            These terms govern use of atASSET. Before creating an account or ordering a paid
            service, read them together with the Privacy Policy and the specific quote or plan
            terms. Acknowledging the Privacy Policy records that it has been brought to your
            attention; it is not blanket consent to marketing, publication of private records or
            unrelated use of personal information.
          </p>
          <p>
            You must be at least 18 and legally capable of contracting. If acting for a
            business, owner or client, you must have authority for that action and must not
            grant access or accept obligations beyond that authority. An invitation or a payment by a Dealer or Supplier does not, by itself, establish that the Owner has accepted these terms
            or authorised access.
          </p>
        </details>
        <details id="operator">
          <summary><h2>6. The operator and contracting party</h2></summary>
          <p>
            atASSET is the trading name of Kuyler Chris Geldenhuys, an individual operating in
            South Africa. It is not currently an incorporated company or a VAT-registered
            vendor. References to atASSET, we or us mean this operator, not a separate
            limited-liability company.
          </p>
          <p>
            Business address and address for legal notices and service of documents:
            {' '}{BILLING_ISSUER.address}, South Africa.
          </p>
          <p>
            Website: https://www.atasset.co.za. Email for support, contractual notices and
            privacy requests: {ATASSET_CONTACT_EMAIL}. Telephone: +27 62 572 1650. Any future change
            of operator will be communicated with the relevant legal identity and effective
            date; it will not retrospectively remove accrued rights or authorise unrelated data
            use.
          </p>
        </details>
        <details id="service">
          <summary><h2>7. The atASSET service</h2></summary>
          <p>
            atASSET provides digital tools for asset estimates, Asset Registers, documents,
            values, costs, fuel, maintenance, licensing, finance, insurance, accounting-related
            records, budgets, reports, QR-linked information, assisted capture,
            Document Vault, Advert Studio, showrooms, mobile and offline tools, collaboration,
            Discovery and Marketplace.
            Features may differ by account type, role, subscription and stage of development.
          </p>
          <p>
            atASSET supports the asset lifecycle. It does not replace the official records,
            professional systems or regulated responsibilities of accountants, banks, insurers,
            brokers, dealers, auctioneers, licensing specialists or other professionals.
          </p>
        </details>
        <details id="professionals">
          <summary><h2>8. Professional contributions and responsibility</h2></summary>
          <p>
            Invited professionals may contribute information relevant to their role, such as
            service records, finance details, accounting values, insurance schedules, estimates
            or supporting documents. The contributor is responsible for the accuracy, authority,
            timing and professional standard of that contribution.
          </p>
          <p>
            Unless atASSET expressly agrees otherwise in writing, atASSET is not acting as an
            accountant, auditor, financial services provider, insurer, broker, bank, credit
            provider, dealer, auctioneer, property practitioner, licensing authority or legal
            adviser. A professional relationship is between the owner and the selected provider.
          </p>
          <p>
            Software access, introductions and quote comparisons do not appoint atASSET to recommend
            cover, place insurance or arrange finance. Regulated advice and intermediary services
            require the appropriate authorisation and a separate mandate with the provider. Any
            permitted remuneration, referral interest and conflicts must be disclosed as required before
            proceeding. A commercial agreement alone cannot confer regulatory authority.
          </p>
        </details>
        <details id="estimates">
          <summary><h2>9. Estimates, values and reports</h2></summary>
          <p>
            Estimated values, ranges, projections and reports depend on the
            information supplied, available comparison data, assumptions, asset condition and
            market conditions at the time. They may be incomplete, delayed or incorrect.
          </p>
          <p>
            An output is not a guaranteed sale price, replacement value, insured value, finance
            approval, credit decision, accounting treatment, tax position or certified valuation.
            Obtain an inspection or appropriately qualified advice when a decision requires it.
          </p>
        </details>
        <details id="records">
          <summary><h2>10. Asset records, maintenance and reports</h2></summary>
          <p>
            An Asset Register organises information supplied by users and connected services. It
            is not by itself proof of legal ownership, registration, title, security interests,
            settlement balance, licence validity, insurance cover, compliance or the authenticity
            of an uploaded document.
          </p>
          <p>
            Users must keep original source documents where required, confirm important figures
            with the relevant institution and correct records when circumstances change. Reports
            should be read with their source information, date, scope and stated limitations.
          </p>
          <p>
            Maintenance reminders, family checklists, fuel balances, budgets, location readings
            and projections depend on correct inputs and timely updates. They do not certify
            mechanical safety, detect every fault, replace a manufacturer's instructions or
            guarantee a notification will arrive. Arrange required inspections and act on safety
            issues independently of a reminder.
          </p>
          <p>
            Asset transfers must be authorised by the relevant parties. Transferring an asset
            record does not itself transfer legal title, settle finance, assign insurance or
            permit disclosure of unrelated personal documents. Review the information included
            before approving a transfer.
          </p>
          <p>
            Service intervals and seasonal forecasts depend on usage readings and history. Owners should
            verify dates and arrange the work. A shared task or reminder does not confirm a booking or
            completed repair. Contributors must distinguish proposed work from work done and correct
            inaccurate records promptly.
          </p>
        </details>
        <details id="marketplace">
          <summary><h2>11. Marketplace, Discovery and contact opportunities</h2></summary>
          <p>
            Owners decide whether an asset or selected details may appear in Discovery or
            Marketplace. atASSET may help users discover assets and contact one another, but is
            not automatically the seller, buyer, auctioneer, broker, agent, financier or party to
            a transaction.
          </p>
          <p>
            Users must conduct their own identity, ownership, condition, pricing, finance and
            compliance checks. atASSET does not guarantee that a listing is accurate, that a
            user will respond, or that a transaction, finance application or insurance placement
            will be completed.
          </p>
          <p>
            Advert Studio and showrooms use content and branding supplied or authorised by users.
            You must have rights to the photos, logos and claims you publish. A directory or
            Google Business entry is not proof of a commercial relationship or endorsement. Do
            not infer consent to unsolicited marketing from an enquiry or visible contact
            details. A lead, listing or partner subscription does not guarantee enquiries, sales
            or income.
          </p>
          <h3>Assisted sales</h3>
          <p>
            Publishing an advert does not create a success fee. Before we market or negotiate for you,
            agree a separate written mandate covering the asset, price, scope, term, withdrawal,
            treatment of introduced buyers and approved expenses. You decide whether to accept an offer
            unless you expressly grant further authority. The buyer pays you directly.
          </p>
          <p>
            Select the flat fee using the selling price excluding VAT and confirm the amount before
            marketing. Agree any change in writing. The fee falls due only after cleared payment and
            agreed completion. A failed sale alone earns no success fee. Only agreed costs such as
            advertising, inspection, transport or travel may be incurred with prior approval. A partner
            share comes from the agreed fee.
          </p>
        </details>
        <details id="integrations">
          <summary><h2>12. Assisted capture, AI and connected services</h2></summary>
          <p>
            When you submit an invoice, fuel slip, document or photograph for capture, you
            authorise atASSET staff and necessary service providers to handle it for that
            task. Supply legible, relevant material and accurate allocation instructions. We may
            request clarification, reject unsafe or unsuitable files and require the Owner's
            approval before a third-party contribution becomes a final record.
          </p>
          <p>
            An upload receipt or pending entry is not confirmation that the item has been added
            to the ledger. Capture verification checks the recording process; it is not an
            audit, certification of authenticity, confirmation of payment or approval of a tax
            deduction. Check final entries and report errors. atASSET remains responsible for
            the standard of its own paid capture service.
          </p>
          <p>
            Turnaround and charges are those stated when you request the service or in the
            accepted quote. If we cannot meet a stated turnaround, we will communicate the delay
            and available remedy. Nothing here converts a paid service commitment into an
            unlimited discretion to delay. A software subscription does not include unlimited
            staff capture or administration unless expressly agreed.
          </p>
          <p>
            Connected systems, maps, messaging and external sharing services have their own
            terms. A future integration requires the relevant authorisation before access
            begins. Review imported or extracted information and check recipients before
            sharing. We remain responsible for our own integration and provider-selection
            obligations; an external provider's involvement does not waive your statutory
            rights.
          </p>
          <h3>AI and accounting access</h3>
          <p>
            Check your authority before connecting an assistant or accounting organisation, especially
            for client records. A read-only assistant can receive and retain information but cannot edit
            your register through that connection. Verify answers against source records. Review bill
            references, duplicates, amounts and asset allocation before saving imports. Disconnect
            services when authority ends and manage previously delivered copies with the recipient.
          </p>
        </details>
        <details id="content">
          <summary><h2>13. Your content and atASSET improvements</h2></summary>
          <p>
            You retain your rights in uploaded information, photos and documents, subject to the
            rights of other people. You grant atASSET a non-exclusive licence to store, copy,
            organise, extract, format and display that content to provide the requested service
            and authorised sharing, and to secure and support it. Necessary providers may
            process it for those purposes under appropriate obligations. This is not a transfer
            of ownership or an unrestricted licence to sell private records.
          </p>
          <p>
            We may use relevant information to improve catalogues, estimate methods,
            replacement-price assumptions, data quality and product performance within the
            purposes, lawful bases and safeguards explained in the Privacy Policy, especially{' '}
            <Link href="/privacy-policy#improvement">the section on data improvement</Link>. Reusable research, statistics and benchmarks should use genuinely
            de-identified or aggregated information. Account IDs and hashes alone do not
            establish de-identification. Private documents are not licensed for a third party's
            own general-purpose AI training.
          </p>
          <p>
            The content licence lasts only while necessary for the agreed service, authorised
            sharing and lawful retention. Genuinely de-identified statistics and insights may
            remain useful after account closure. They must not identify a customer or expose
            confidential records. atASSET retains rights in its software, branding and
            original methods and outputs, without taking ownership of your source material or
            restricting statutory data rights.
          </p>
        </details>
        <details id="processing">
          <summary><h2>14. Where atASSET processes records on your behalf</h2></summary>
          <p>
            For customer-controlled personal information that we handle as an operator, your
            authorised use of the service and written instructions define the processing
            mandate: hosting, organising, updating, reporting, sharing as instructed and
            assisting with deletion or return for the service period. Records can concern
            owners, employees, customers, suppliers and professional contacts. We may question
            or decline an instruction that appears unlawful.
          </p>
          <p>
            We must keep that information confidential, limit staff and provider access to the
            authorised purpose, maintain appropriate security measures, and require appropriate
            written obligations from operators engaged to assist us. We must notify the relevant
            responsible party immediately of a suspected unauthorised access or acquisition
            where POPIA requires it, and reasonably assist with rights requests, incident
            investigation and lawful return, restriction or deletion.
          </p>
          <p>
            Our separate responsible-party processing for accounts, security, billing and
            limited improvement is explained in the Privacy Policy and needs its own lawful
            basis. A customer mandate does not authorise unrestricted reuse of another person's
            information. Contact us before uploading information that needs special processing
            terms or residency arrangements; any agreed written addendum must be consistent with
            applicable law.
          </p>
        </details>
        <details id="acceptable-use">
          <summary><h2>15. Acceptable use</h2></summary>
          <p>
            You may not:
          </p>
          <ul>
            {prohibitedUse.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </details>
        <details id="availability">
          <summary><h2>16. Availability, changes and third-party services</h2></summary>
          <p>
            We use reasonable efforts to maintain a
            reliable and secure service, but cannot promise uninterrupted access, permanent
            storage or error-free operation. Keep independent copies of records that are legally
            or operationally critical.
          </p>
          <p>
            We may add, improve, restrict or retire features for security, legal, technical or
            commercial reasons. We will give reasonable notice where a change materially affects
            a paid service and notice is practical.
          </p>
          <p>
            Offline changes remain on the device until successfully synchronised. Access
            revocations cannot be applied immediately to a disconnected copy, and clearing
            storage or losing the device may lose unsynchronised work. Use trusted devices,
            protect offline PINs and keep necessary originals. Reminders, email, GPS and push
            delivery depend on network and device availability.
          </p>
        </details>
        <details id="termination">
          <summary><h2>17. Suspension, termination and data export</h2></summary>
          <p>
            atASSET may restrict or suspend access where reasonably necessary to address
            security risk, unlawful use, material breach, non-payment, harm to another user or a
            legal requirement. Where appropriate, we will explain the reason and provide a chance
            to remedy the issue.
          </p>
          <p>
            You may stop using the service and request account closure. Before closure, export
            records you are entitled to keep, or contact us for assistance if access is restricted.
            A payment dispute does not remove statutory privacy or access rights. Some information may be retained as explained in
            the Privacy Policy, including lawful audit, dispute and backup records.
          </p>
          <p>
            Cancellation, archiving and deletion are different actions. Private records are not
            made public when an account is suspended. We will give reasonable notice of a
            planned service closure or material removal of stored records where lawful and
            practical, with an opportunity for authorised export. Legal holds, recovery delays,
            backups and recipients' independent copies are addressed in the Privacy Policy;
            there is no promise of either immediate universal erasure or permanent free storage.
          </p>
        </details>
        <details id="liability">
          <summary><h2>18. Disclaimers, risk and limitation of liability</h2></summary>
          <p>
            To the extent permitted by law, atASSET is not responsible for indirect or
            consequential loss, loss of profit or opportunity, or a decision made by a user or
            third-party professional in reliance on user-supplied information, an estimate,
            report, listing or external service.
          </p>
          <p>
            These provisions do not excuse atASSET from its own data-protection, security,
            confidentiality or service-quality duties. Nothing in these terms excludes or limits
            liability for fraud, wilful misconduct,
            gross negligence, or any liability or consumer right that cannot lawfully be excluded
            or limited. Any responsibility that remains will be assessed under applicable law and
            any separate written agreement for the affected service.
          </p>
        </details>
        <details id="general">
          <summary><h2>19. General terms, governing law and contact</h2></summary>
          <p>
            These terms are governed by South African law. Before starting formal proceedings,
            the parties should try in good faith to resolve a dispute through written discussion,
            without limiting any right to approach a regulator, tribunal or court.
          </p>
          <p>
            We may update these terms as the service and its account roles develop. We will post
            the revised terms and date, and provide reasonable notice of material changes where
            required. Material changes apply prospectively and require renewed agreement where the law
            or the affected contract requires it. If you do not accept a material change, contact
            us about cancellation and any applicable refund before it takes effect. A change
            cannot retrospectively authorise new data uses or remove accrued rights.
          </p>
          <p>
            Notices and contractual questions may be sent to atASSET at{' '}
            <a href={`mailto:${ATASSET_CONTACT_EMAIL}`}>{ATASSET_CONTACT_EMAIL}</a>. Electronic notices may also be
            sent to the email address linked to your account.
          </p>
        </details>
      </LegalDocument>
      <PublicPageSchema path="/terms-of-service" />
    </main>
  );
}
