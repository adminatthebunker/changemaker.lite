declare module 'geolite2-redist' {
  interface DbPaths {
    GeoLite2ASN: string;
    GeoLite2City: string;
    GeoLite2Country: string;
  }

  interface GeoLite2 {
    downloadDbs(): Promise<DbPaths>;
    open<T>(dbType: string, reader: (path: string) => Promise<T>): Promise<T>;
  }

  const geolite2: GeoLite2;
  export default geolite2;
}
