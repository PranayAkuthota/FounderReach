import { describe, expect, it } from 'vitest';
import {
  classifyPostMxConfidence,
  detectMailProvider,
  extractDomainFromWebsite,
  isRoleAccountEmail,
} from '../emailVerification.service.js';

describe('Email discovery classification and domain helpers', () => {
  it('extracts normalized corporate domains from official websites', () => {
    expect(extractDomainFromWebsite('https://www.sarvam.ai/careers')).toBe('sarvam.ai');
    expect(extractDomainFromWebsite('https://signoz.io')).toBe('signoz.io');
    expect(extractDomainFromWebsite('https://www.1mg.com')).toBe('1mg.com');
  });

  it('detects mail providers from MX hostnames and identifies role accounts', () => {
    expect(detectMailProvider([{ exchange: 'aspmx.l.google.com' }])).toBe('Google Workspace');
    expect(detectMailProvider([{ exchange: 'acme-com.mail.protection.outlook.com' }])).toBe(
      'Microsoft 365',
    );
    expect(detectMailProvider([{ exchange: 'mx.zoho.in' }])).toBe('Zoho Mail');
    expect(detectMailProvider([])).toBeNull();

    expect(isRoleAccountEmail('hello@startup.in')).toBe(true);
    expect(isRoleAccountEmail('pranay@signoz.io')).toBe(false);
    expect(isRoleAccountEmail(null)).toBe(false);
  });

  it('never turns inferred pattern addresses into verified addresses after MX check', () => {
    // Inferred + valid MX => stays INFERRED (domain routing MX_VALID recorded separately, NOT verified!)
    const inferredValid = classifyPostMxConfidence({
      currentConfidence: 'INFERRED',
      isPubliclyListed: false,
      email: 'vivek@sarvam.ai',
      mxValid: true,
    });
    expect(inferredValid.emailConfidence).toBe('INFERRED');
    expect(inferredValid.verificationStatus).toBe('MX_VALID');

    // Inferred + invalid MX => stays INFERRED with MX_INVALID
    const inferredInvalid = classifyPostMxConfidence({
      currentConfidence: 'INFERRED',
      isPubliclyListed: false,
      email: 'vivek@sarvam.ai',
      mxValid: false,
    });
    expect(inferredInvalid.emailConfidence).toBe('INFERRED');
    expect(inferredInvalid.verificationStatus).toBe('MX_INVALID');

    // Publicly listed stays PUBLICLY_LISTED with MX_VALID
    const publicValid = classifyPostMxConfidence({
      currentConfidence: 'PUBLICLY_LISTED',
      isPubliclyListed: true,
      email: 'pranay@signoz.io',
      mxValid: true,
    });
    expect(publicValid.emailConfidence).toBe('PUBLICLY_LISTED');
    expect(publicValid.verificationStatus).toBe('MX_VALID');

    // Unknown (null email) + valid MX => DOMAIN_VERIFIED (domain routing confirmed, no mailbox known)
    const unknownValid = classifyPostMxConfidence({
      currentConfidence: 'UNKNOWN',
      isPubliclyListed: false,
      email: null,
      mxValid: true,
    });
    expect(unknownValid.emailConfidence).toBe('DOMAIN_VERIFIED');
    expect(unknownValid.verificationStatus).toBe('MX_VALID');

    // Unknown (null email) + failed MX => stays UNKNOWN
    const unknownInvalid = classifyPostMxConfidence({
      currentConfidence: 'UNKNOWN',
      isPubliclyListed: false,
      email: null,
      mxValid: false,
    });
    expect(unknownInvalid.emailConfidence).toBe('UNKNOWN');
    expect(unknownInvalid.verificationStatus).toBe('MX_INVALID');
  });
});

