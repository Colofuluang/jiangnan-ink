import { handlePoemToScene } from '../../api/ai/poem-to-scene';
import { bridgeNetlifyRequest } from './_bridge';

export default function handler(request: Request): Promise<Response> {
  return bridgeNetlifyRequest(request, handlePoemToScene);
}
