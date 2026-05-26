import {
  LegalBullet,
  LegalInfoPage,
  LegalLink,
  LegalParagraph,
  LegalSection,
} from '../src/components/LegalInfoPage';
import { LEGAL_LINKS, UGC_TERMS_SUMMARY } from '../src/legal/policies';

export default function TermsPage() {
  return (
    <LegalInfoPage title="Terms of Use">
      <LegalSection title="Acceptable Use">
        <LegalParagraph>
          OurFreePantry is for finding, donating to, and maintaining community food pantry information.
          By using the app, you agree to use it lawfully and to submit only helpful, accurate pantry content.
        </LegalParagraph>
        {UGC_TERMS_SUMMARY.map((item) => (
          <LegalBullet key={item}>{item}</LegalBullet>
        ))}
      </LegalSection>

      <LegalSection title="User Content">
        <LegalParagraph>
          Pantry details, photos, reports, and chat feedback may be reviewed for safety and quality.
          OurFreePantry may remove content, limit access, or suspend accounts that submit harmful,
          illegal, misleading, explicit, abusive, or privacy-violating material.
        </LegalParagraph>
      </LegalSection>

      <LegalSection title="No Guarantee of Accuracy">
        <LegalParagraph>
          Pantry information can change quickly. The app is offered as a community information tool and
          does not guarantee food availability, pantry hours, accessibility, or route safety.
        </LegalParagraph>
      </LegalSection>

      <LegalSection title="Contact">
        <LegalParagraph>Questions about these terms can be sent to support.</LegalParagraph>
        <LegalLink label="Contact support" url={`mailto:${LEGAL_LINKS.contactEmail}`} />
      </LegalSection>
    </LegalInfoPage>
  );
}
