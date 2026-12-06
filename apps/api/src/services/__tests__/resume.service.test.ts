import { describe, expect, it } from 'vitest';
import {
  extractResumeDeterministically,
  validatePdfBuffer,
} from '../resume.service.js';

describe('Resume validation and deterministic extraction', () => {
  it('rejects empty buffers and non-PDF file signatures', () => {
    expect(() => validatePdfBuffer(Buffer.alloc(0))).toThrow(/empty/i);
    expect(() => validatePdfBuffer(Buffer.from('<html><script>alert(1)</script></html>'))).toThrow(
      /Invalid PDF signature/i,
    );
    expect(() => validatePdfBuffer(Buffer.from('%PDF-1.4\n...'))).not.toThrow();
  });

  it('extracts structured candidate facts without inventing missing details', () => {
    const sampleResumeText = `
Ananya Verma
Bengaluru, India
ananya.verma@example.in | +91 98765 43210
https://linkedin.com/in/ananyaverma | https://github.com/ananyaverma

Summary
Final-year computer science builder focused on TypeScript, backend systems, and developer tools.

Education
IIT Madras
B.Tech in Computer Science and Engineering, 2026

Experience
Software Engineering Intern — Razorpay | May 2025 - Jul 2025
• Built TypeScript reconciliation services backed by PostgreSQL and Redis.

Projects
TraceFlow — Open-source API latency profiler in Node.js and React

Skills
TypeScript, React, Node.js, PostgreSQL, Redis, Docker, Python

Interests
Developer Tools, Fintech
`;

    const result = extractResumeDeterministically(sampleResumeText);

    expect(result.extracted.email).toBe('ananya.verma@example.in');
    expect(result.extracted.phone).toContain('98765');
    expect(result.extracted.currentLocation).toBe('Bengaluru');
    expect(result.extracted.college).toContain('IIT Madras');
    expect(result.extracted.degree).toContain('B.Tech');
    expect(result.extracted.graduationYear).toBe(2026);
    expect(result.extracted.skills).toEqual(
      expect.arrayContaining(['TypeScript', 'React', 'Node.js', 'PostgreSQL', 'Redis', 'Docker']),
    );
    expect(result.extracted.pastCompanies.length).toBeGreaterThanOrEqual(1);
    expect(result.extracted.pastCompanies[0]?.company).toContain('Razorpay');
    expect(result.extracted.projects.length).toBeGreaterThanOrEqual(1);
    expect(result.extracted.interests).toEqual(
      expect.arrayContaining(['Developer Tools', 'Fintech']),
    );
    expect(result.extracted.linkedinUrl).toBe('https://linkedin.com/in/ananyaverma');
    expect(result.extracted.githubUrl).toBe('https://github.com/ananyaverma');
    // Years of experience was not stated, so it must stay null (never fabricated)
    expect(result.extracted.yearsOfExperience).toBeNull();
  });

  it('flags missing fields for manual review when resume text is sparse', () => {
    const result = extractResumeDeterministically('John Doe\nStudent');
    expect(result.warnings.length).toBeGreaterThan(0);
    expect(result.needsReviewFields).toEqual(
      expect.arrayContaining(['email', 'college', 'skills']),
    );
  });
});

