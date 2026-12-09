import { handleChronicle } from '../../api/ai/chronicle';
import { bridgeNetlifyRequest } from './_bridge';

export default function handler(request: Request): Promise<Response> {
  return bridgeNetlifyRequest(request, handleChronicle);
}
