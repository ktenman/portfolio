package ee.tenman.portfolio.domain

import jakarta.persistence.Column
import jakarta.persistence.Entity
import jakarta.persistence.Table

@Entity
@Table(name = "user_setting")
class UserSetting(
  @Column(nullable = false)
  var userId: String,
  @Column(nullable = false)
  var name: String,
  @Column(nullable = false)
  var value: String,
) : BaseEntity()
