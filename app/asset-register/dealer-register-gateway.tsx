'use client';
import { PageHelpHeading } from '../../components/PageHelp';

import { groupRegisters, registerCountLabel, type RegisterKind } from '../../lib/register-choice';
import AppHeader from '../../components/AppHeader';
import { WorkspaceTile } from '../workspace/workspace-grid';
import valuationStyles from '../valuation/page.module.css';
import entryStyles from '../marketplace/marketplace-entry.module.css';

type DealerRegisterOption = {
  id: string;
  businessName: string;
  addressLine1: string;
  assetCount: number;
  totalValue: number;
  isPrimary: boolean;
  registerKind?: RegisterKind;
};

function registerHref(register: DealerRegisterOption, view: 'dealer' | 'client', workspacePath: string): string {
  const params = new URLSearchParams({
    dealerView: view,
    registerId: register.id,
  });
  return `${workspacePath}?${params.toString()}`;
}

export default function DealerRegisterGateway({
  registers,
  showAppHeader = true,
  workspacePath = '/asset-register',
  registerManagementHref = '/asset-registers',
}: {
  registers: DealerRegisterOption[];
  showAppHeader?: boolean;
  workspacePath?: string;
  registerManagementHref?: string;
}) {
  const { business, client } = groupRegisters(registers);
  const dealerRegister = business.length === 1 && business[0].isPrimary ? business[0] : null;
  const businessLabel = business.length === 0 ? 'Create Business Asset Register'
    : business.length === 1 ? 'Business Asset Register' : 'Business Asset Registers';

  return (
    <main className={valuationStyles.page}>
      {showAppHeader ? <AppHeader active="asset-register" brandAlignment="working-column" /> : null}

      <div className={`${valuationStyles.container} ${entryStyles.entryContainer}`}>
        <section className={`${valuationStyles.wizardShell} ${valuationStyles.sectorWizardShell} ${entryStyles.entryShell}`}>
          <div className={`${valuationStyles.wizardCard} ${valuationStyles.sectorWizardCard} ${entryStyles.entryCard}`}>
            <div className={`${valuationStyles.stepContent} ${valuationStyles.sectorStepContent} ${entryStyles.entryContent}`}>
              <div className={`${valuationStyles.sectorStart} ${entryStyles.entryStart}`}>
                <div className={`${valuationStyles.sectorIntro} ${entryStyles.entryIntro}`}>
                  <PageHelpHeading topic="dealerRegisterChoice"><h1 className={`${valuationStyles.stepTitle} ${entryStyles.entryTitle}`}>Choose an Asset Register</h1></PageHelpHeading>
                  <p className={`${valuationStyles.stepText} ${entryStyles.entryText}`} style={{ maxWidth: 'none' }}>
                    Work with your business&apos;s own assets or open an Asset Register managed for a client.
                  </p>
                </div>

                <nav className={`${valuationStyles.sectorLargeGrid} ${entryStyles.entryGrid} ${entryStyles.largeChoiceGrid}`} aria-label="Asset Register choices">
                  <WorkspaceTile
                    label={businessLabel}
                    href={dealerRegister ? registerHref(dealerRegister, 'dealer', workspacePath) : `${registerManagementHref}?kind=business`}
                    description={business.length ? 'Manage business assets' : 'Create the business register'}
                    detail={registerCountLabel(business.length)}
                    topic="register"
                  />
                  <WorkspaceTile
                    label="Client Asset Registers"
                    href={`${registerManagementHref}?kind=client`}
                    description="Manage client assets"
                    detail={registerCountLabel(client.length)}
                    topic="registers"
                  />
                </nav>
              </div>
            </div>
          </div>
        </section>
      </div>

    </main>
  );
}
