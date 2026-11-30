import { CountryResponse, Reader } from 'mmdb-lib';
import path from 'path';
const fs = require('fs');

export interface GeoLocation {
  country: string | null;
  // kept for older manifests, which were looked up by city; new ones are country only
  region: string | null;
  city: string | null;
}

// DB-IP's free country database (CC BY 4.0), downloaded when the image is
// built, so visitors' addresses are looked up on the server and never sent anywhere
const DEFAULT_DB_PATH = path.join(__dirname, '../../../geo/dbip-country-lite.mmdb');

export default class GeoService {
  private reader: Reader<CountryResponse> | null = null;

  constructor(dbPath: string = process.env.GEO_DB_PATH || DEFAULT_DB_PATH) {
    try {
      this.reader = new Reader<CountryResponse>(fs.readFileSync(dbPath));
      const built = this.reader.metadata.buildEpoch.toISOString().slice(0, 10);
      console.log(`GeoService: location database built ${built}`);
    } catch (err) {
      console.log(`GeoService: no location database at ${dbPath}, so uploads won't record a country (${err})`);
    }
  }

  public lookupLocation(ip: string): GeoLocation {
    const empty: GeoLocation = { country: null, region: null, city: null };
    const reader = this.reader;
    if (!ip || !reader) return empty;
    try {
      // private and loopback addresses (local dev, health checks) aren't in the database
      const country = reader.get(ip)?.country?.names?.en ?? null;
      return { ...empty, country };
    } catch {
      // not an IP address
      return empty;
    }
  }
}
