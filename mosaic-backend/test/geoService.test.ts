import { describe, expect, it } from 'vitest';
import { existsSync } from 'fs';
import { join } from 'path';
import GeoService from '../lib/MosaicServices/GeoService/GeoService';

const empty = { country: null, region: null, city: null };

describe('GeoService without a database', () => {
  const service = new GeoService(join(__dirname, 'no-such-database.mmdb'));

  it('records no location instead of failing the upload', () => {
    expect(service.lookupLocation('8.8.8.8')).toEqual(empty);
  });
});

// the database is downloaded when the docker image is built; locally, set
// GEO_DB_PATH or put it in mosaic-backend/geo/ to run these
const dbPath = process.env.GEO_DB_PATH || join(__dirname, '../geo/dbip-country-lite.mmdb');

describe.skipIf(!existsSync(dbPath))('GeoService with the DB-IP country database', () => {
  const service = new GeoService(dbPath);

  it('finds the country of IPv4 and IPv6 addresses', () => {
    expect(service.lookupLocation('8.8.8.8')).toEqual({ ...empty, country: 'United States' });
    expect(service.lookupLocation('2001:4860:4860::8888').country).not.toBeNull();
  });

  it('records nothing for private addresses or text that is not an address', () => {
    for (const ip of ['10.1.2.3', '192.168.0.1', '127.0.0.1', '::1', '', 'not-an-ip']) {
      expect(service.lookupLocation(ip)).toEqual(empty);
    }
  });
});
