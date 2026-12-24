package ee.tenman.portfolio.configuration

import com.oracle.svm.core.annotate.Alias
import com.oracle.svm.core.annotate.Substitute
import com.oracle.svm.core.annotate.TargetClass
import com.oracle.svm.core.annotate.TargetElement
import tools.jackson.databind.introspect.AnnotatedMember
import tools.jackson.databind.ser.BeanPropertyWriter

@TargetClass(BeanPropertyWriter::class)
class BeanPropertyWriterSubstitution {
  @Alias
  @TargetElement(name = "_member")
  private var member: AnnotatedMember? = null

  @Substitute
  fun get(bean: Any): Any? = member?.getValue(bean)
}
