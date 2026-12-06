import { expect, test } from '@rstest/core';
import { organizationNameOf } from './organization';

test('a plain name stays as it is, trimmed', () => {
  expect(organizationNameOf(' acme-corp1 ')).toBe('acme-corp1');
});

test('an address copied from the browser gives the organization of it', () => {
  expect(organizationNameOf('https://dev.azure.com/medipalprojects/')).toBe('medipalprojects');
  expect(organizationNameOf('https://dev.azure.com/medipalprojects/_usersSettings/tokens')).toBe('medipalprojects');
  expect(organizationNameOf('dev.azure.com/acme')).toBe('acme');
  expect(organizationNameOf('HTTPS://DEV.AZURE.COM/acme?x=1#y')).toBe('acme');
  expect(organizationNameOf('https://acme.visualstudio.com/DefaultCollection')).toBe('acme');
});

test('anything else is not an organization', () => {
  for (const input of ['', '   ', 'acme/x', '../x', 'https://example.com/acme', 'https://dev.azure.com/', 'https://dev.azure.com/-bad', 'https://dev.azure.com/a b', 'a'.repeat(51), 'https://.visualstudio.com']) {
    expect(organizationNameOf(input), input).toBeNull();
  }
});
