declare module '@google/genai' {
  export class GoogleGenAI {
    constructor(opts?: any);
    models: {
      generateContent(opts: any): Promise<any>;
    };
  }

  export { GoogleGenAI };
  export default GoogleGenAI;
}
