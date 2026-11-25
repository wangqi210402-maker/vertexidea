import type { Db } from '../../infra/pg.js'
import type { ObjectStorePort } from '../../infra/object-store.js'
import type { JobService } from '../jobs/job-service.js'
import type { ProductService } from '../catalog/product-service.js'
import type { UploadService } from '../catalog/upload-service.js'
import { DetailTemplateService } from './detail-template-service.js'
import { GenerateService } from './generate-service.js'
import { PacketService } from './packet-service.js'
import { ProjectService } from './project-service.js'

export class ReplicateService {
  readonly packets: PacketService
  readonly projects: ProjectService
  readonly generate: GenerateService
  readonly detailTemplates: DetailTemplateService

  constructor(deps: {
    db: Db
    objects: ObjectStorePort
    uploads: UploadService
    jobs: JobService
    products: ProductService
    signedUrlTtlSec: number
  }) {
    this.packets = new PacketService(
      deps.db,
      deps.objects,
      deps.uploads,
      deps.signedUrlTtlSec,
    )
    this.projects = new ProjectService(deps.db, this.packets, deps.products)
    this.generate = new GenerateService(
      deps.db,
      deps.objects,
      deps.jobs,
      this.packets,
      deps.signedUrlTtlSec,
    )
    this.detailTemplates = new DetailTemplateService(
      deps.db,
      deps.objects,
      this.packets,
      deps.signedUrlTtlSec,
    )
  }
}
